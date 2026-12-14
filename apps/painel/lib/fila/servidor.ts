import 'server-only';

import { configuracaoKapsoDeAmbiente, criarCanalKapso } from '@4zap/whatsapp';
import { createAdminClient } from '@/lib/supabase/server-admin';
import { criarDependenciasWebhook } from '@/lib/webhook/servidor';
import { proximoInstanteNaJanela } from '../campanhas/ritmo';
import { criarLojaIdempotenciaBanco } from './loja-banco';
import { processarLote, type EnvioDaFila, type ResumoProcessamento } from './processar';

/**
 * Reivindica o lote vencido da fila (função `claim_envios_vencidos` do
 * banco, atômica com SKIP LOCKED) e envia cada mensagem pelo canal,
 * com a loja de idempotência respaldada pelo banco. Chamado pelo
 * pg_cron via POST /api/fila/processar, um lote por minuto.
 */

// Nova tentativa daqui a 2 minutos, ou na próxima abertura da janela.
const MINUTOS_PARA_REAGENDAR = 2;

interface LinhaClaim {
  envio_id: string;
  conta_id: string;
  campanha_id: string;
  campanha_status: string;
  telefone_e164: string;
  chave_idempotencia: string;
  tentativas: number;
  nome_modelo: string;
  idioma_modelo: string;
  imagem_url_modelo: string | null;
}

export async function processarFilaPendente(limite = 10): Promise<ResumoProcessamento> {
  const supabase = createAdminClient();

  let canal;
  try {
    canal = criarCanalKapso({
      ...configuracaoKapsoDeAmbiente(process.env),
      lojaIdempotencia: criarLojaIdempotenciaBanco(supabase),
    });
  } catch {
    // Canal não configurado (ex.: sandbox sem IDs): nada sai, a fila
    // fica como está para a próxima chamada do cron.
    return {
      reclamados: 0,
      enviadas: 0,
      falharam: 0,
      reagendadas: 0,
      incertos: 0,
      ignoradas: 0,
    };
  }

  const { data, error } = await supabase.rpc('claim_envios_vencidos', {
    p_limite: limite,
  });
  if (error) throw new Error(error.message);

  const envios: EnvioDaFila[] = ((data ?? []) as LinhaClaim[]).map((linha) => ({
    id: linha.envio_id,
    contaId: linha.conta_id,
    campanhaId: linha.campanha_id,
    campanhaStatus: linha.campanha_status,
    telefoneE164: linha.telefone_e164,
    chaveIdempotencia: linha.chave_idempotencia,
    tentativas: linha.tentativas,
    nomeModelo: linha.nome_modelo,
    imagemUrlModelo: linha.imagem_url_modelo,
  }));

  const contaDoEnvio = new Map(envios.map((envio) => [envio.id, envio.contaId]));

  async function atualizar(envioId: string, valores: Record<string, unknown>): Promise<void> {
    const contaId = contaDoEnvio.get(envioId);
    if (contaId === undefined) throw new Error(`Envio ${envioId} fora do lote reivindicado.`);
    const { error: erroAtualizacao } = await supabase
      .from('envios')
      .update({ ...valores, atualizado_em: new Date().toISOString() })
      .eq('conta_id', contaId)
      .eq('id', envioId);
    if (erroAtualizacao) throw new Error(erroAtualizacao.message);
  }

  const regrasDoWebhook = criarDependenciasWebhook(supabase);

  return processarLote(envios, {
    canal,
    aoMarcarEnviada: async (envioId, idMensagem) => {
      await atualizar(envioId, {
        status: 'enviada',
        id_mensagem_externo: idMensagem,
        enviado_em: new Date().toISOString(),
        ultimo_erro: null,
      });
    },
    aoMarcarFalha: async (envioId, erro) => {
      await atualizar(envioId, { status: 'falhou', ultimo_erro: erro });
    },
    aoReagendar: async (envioId, erro) => {
      await atualizar(envioId, {
        status: 'na_fila',
        ultimo_erro: erro,
        agendado_para: proximoInstanteNaJanela(
          new Date(Date.now() + MINUTOS_PARA_REAGENDAR * 60_000),
        ).toISOString(),
      });
    },
    aoMarcarIncerto: async (envioId, erro) => {
      await atualizar(envioId, { status: 'incerto', ultimo_erro: erro });
    },
    aoCancelar: async (envioId) => {
      await atualizar(envioId, { status: 'cancelada' });
    },
    aoPausarCampanha: (contaId, campanhaId, codigoErro, aviso) =>
      regrasDoWebhook.pausarCampanha(contaId, campanhaId, codigoErro, aviso),
    aoAdicionarNaoAceitou: (contaId, telefoneE164, motivo) =>
      regrasDoWebhook.adicionarNaoAceitou(contaId, telefoneE164, motivo),
    aoRemoverNumeroDasListas: (contaId, telefoneE164) =>
      regrasDoWebhook.removerNumeroDasListas(contaId, telefoneE164),
  });
}
