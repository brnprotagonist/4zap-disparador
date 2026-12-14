import 'server-only';

import { configuracaoKapsoDeAmbiente, criarCanalKapso } from '@4zap/whatsapp';
import { createAdminClient } from '@/lib/supabase/server-admin';
import {
  aplicarProtecoesQualidadeNoBanco,
  obterTelefonesDistintos24h,
} from '@/lib/protecoes/servidor';
import { criarLojaIdempotenciaBanco } from './loja-banco';
import { processarLote, type EnvioDaFila, type ResumoProcessamento } from './processar';

/**
 * Reivindica o lote vencido da fila (função `claim_envios_vencidos` do
 * banco, atômica com SKIP LOCKED) e envia cada mensagem pelo canal,
 * com a loja de idempotência respaldada pelo banco. Chamado pelo
 * pg_cron via POST /api/fila/processar, um lote por minuto.
 */

// Daqui a 2 minutos o envio volta a estar vencido e pode ser reclamado.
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
      ignoradas: 0,
      adiadasLimite24h: 0,
    };
  }

  // Início da rodada, antes de qualquer envio: qualidade do Número e de
  // cada Modelo das campanhas ativas. Amarela pausa, vermelha para — as
  // pausadas/paradas saem do claim (status diferente de `ativa`).
  await aplicarProtecoesQualidadeNoBanco(canal, undefined, supabase);
  const telefones24h = await obterTelefonesDistintos24h(undefined, supabase);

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

  async function atualizar(envioId: string, valores: Record<string, unknown>): Promise<void> {
    const { error: erroAtualizacao } = await supabase
      .from('envios')
      .update(valores)
      .eq('id', envioId);
    if (erroAtualizacao) throw new Error(erroAtualizacao.message);
  }

  return processarLote(envios, {
    canal,
    telefonesDistintosUltimas24h: telefones24h,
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
        agendado_para: new Date(Date.now() + MINUTOS_PARA_REAGENDAR * 60_000).toISOString(),
      });
    },
    aoCancelar: async (envioId) => {
      await atualizar(envioId, { status: 'cancelada' });
    },
  });
}
