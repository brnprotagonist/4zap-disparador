import 'server-only';

import { configuracaoKapsoDeAmbiente, criarCanalKapso } from '@4zap/whatsapp';
import { createAdminClient } from '@/lib/supabase/server-admin';
import { criarDependenciasWebhook } from '@/lib/webhook/servidor';
import { avaliarAquecimentoNoBanco, lerLimiteAquecimento } from '../aquecimento/servidor';
import { LIMITE_META_24H, tamanhoDoLote } from '../protecoes/limite-24h';
import { aplicarProtecoesQualidadeNoBanco, contarTelefones24h } from '../protecoes/servidor';
import { proximoInstanteNaJanela } from '../campanhas/ritmo';
import { marcarCampanhasConcluidas } from './conclusao';
import { criarLojaIdempotenciaBanco } from './loja-banco';
import { marcarModeloDaCampanhaDesconhecido, relerModelosDasCampanhasAtivas } from './modelos-meta';
import { canalConfigurado } from './processar-rota';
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

async function legendasDasCampanhas(
  supabase: ReturnType<typeof createAdminClient>,
  campanhaIds: string[],
): Promise<Map<string, string>> {
  if (campanhaIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from('campanhas')
    .select('id, modelos(legenda)')
    .in('id', campanhaIds);
  if (error) throw new Error(error.message);
  const legendas = new Map<string, string>();
  for (const linha of data ?? []) {
    const modelo = Array.isArray(linha.modelos) ? linha.modelos[0] : linha.modelos;
    if (modelo) legendas.set(linha.id as string, modelo.legenda as string);
  }
  return legendas;
}

async function concluirCampanhas(
  supabase: ReturnType<typeof createAdminClient>,
  agora: Date,
): Promise<void> {
  try {
    await marcarCampanhasConcluidas(supabase, agora);
  } catch (causa) {
    console.error(
      `[fila] Conclusão das Campanhas falhou: ${causa instanceof Error ? causa.message : 'erro desconhecido'}`,
    );
  }
}

export async function processarFilaPendente(limite = 10): Promise<ResumoProcessamento> {
  const supabase = createAdminClient();

  // Antes do claim: com o canal fora do ar a fila fica intacta e a rota
  // responde 503 com o motivo.
  const { canal, modo } = canalConfigurado(() => {
    const configuracao = configuracaoKapsoDeAmbiente(process.env);
    return {
      canal: criarCanalKapso({
        ...configuracao,
        lojaIdempotencia: criarLojaIdempotenciaBanco(supabase),
      }),
      modo: configuracao.modo,
    };
  });

  const resumoVazio: ResumoProcessamento = {
    reclamados: 0,
    enviadas: 0,
    falharam: 0,
    reagendadas: 0,
    incertos: 0,
    ignoradas: 0,
  };
  // Fora da janela de envio o claim não devolve nada; sem isso a qualidade
  // seria lida na Kapso a cada minuto, noite e fim de semana inclusive.
  const agora = new Date();
  if (proximoInstanteNaJanela(agora).getTime() !== agora.getTime()) {
    await concluirCampanhas(supabase, agora);
    return resumoVazio;
  }

  const { qualidadeNumero } = await aplicarProtecoesQualidadeNoBanco({
    canal,
    supabase,
    exigirQualidadeNumero: modo === 'producao',
  });
  await avaliarAquecimentoNoBanco({ supabase, qualidade: qualidadeNumero, agora });

  const limiteDoDia = Math.min(LIMITE_META_24H, await lerLimiteAquecimento(supabase));
  const lote = tamanhoDoLote(limite, await contarTelefones24h(supabase), limiteDoDia);
  if (lote === 0) {
    await concluirCampanhas(supabase, agora);
    return resumoVazio;
  }

  // Modelo pausado ou desativado na Meta sai de `aprovado` antes do claim, sem
  // depender de alguém abrir a aba Modelos. Falha aqui não derruba a fila.
  try {
    await relerModelosDasCampanhasAtivas({ supabase, canal, modo, agora });
  } catch (causa) {
    console.error(
      `[fila] Releitura dos Modelos falhou: ${causa instanceof Error ? causa.message : 'erro desconhecido'}`,
    );
  }

  const { data, error } = await supabase.rpc('claim_envios_vencidos', {
    p_limite: lote,
  });
  if (error) throw new Error(error.message);

  const linhas = (data ?? []) as LinhaClaim[];
  const legendas =
    modo === 'sandbox'
      ? await legendasDasCampanhas(supabase, [...new Set(linhas.map((l) => l.campanha_id))])
      : new Map<string, string>();
  const envios: EnvioDaFila[] = linhas.map((linha) => {
    const legenda = legendas.get(linha.campanha_id);
    return {
      ...(legenda !== undefined ? { legendaModelo: legenda } : {}),
      id: linha.envio_id,
      contaId: linha.conta_id,
      campanhaId: linha.campanha_id,
      campanhaStatus: linha.campanha_status,
      telefoneE164: linha.telefone_e164,
      chaveIdempotencia: linha.chave_idempotencia,
      tentativas: linha.tentativas,
      nomeModelo: linha.nome_modelo,
      imagemUrlModelo: linha.imagem_url_modelo,
    };
  });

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

  const resumo = await processarLote(envios, {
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
    aoMarcarModeloDesconhecido: (contaId, campanhaId) =>
      marcarModeloDaCampanhaDesconhecido(supabase, contaId, campanhaId),
    aoAdicionarNaoAceitou: (contaId, telefoneE164, motivo) =>
      regrasDoWebhook.adicionarNaoAceitou(contaId, telefoneE164, motivo),
    aoRemoverNumeroDasListas: (contaId, telefoneE164) =>
      regrasDoWebhook.removerNumeroDasListas(contaId, telefoneE164),
  });
  await concluirCampanhas(supabase, agora);
  return resumo;
}
