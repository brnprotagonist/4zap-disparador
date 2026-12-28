import 'server-only';

import { lerEstadoAquecimento } from '../aquecimento/servidor';
import { resumirAquecimento, type EstadoAquecimento } from '../aquecimento/trajetoria';
import { diaEmBrasilia } from '../protecoes/relatorio-diario';
import { LIMITE_META_24H } from '../protecoes/limite-24h';
import { createAdminClient } from '@/lib/supabase/server-admin';
import { janelaDeDiasEmBrasilia } from './datas';
import { ehEnviado, STATUS_ENVIADOS } from './envio-status';
import { emBlocos, lerTodasAsPaginas } from './paginacao';
import type { EstadoEnvio, Pendencia, ResumoPainel } from './tipos';

export interface CampanhaResumo {
  id: string;
  nome: string;
  status: string;
  avisoPausa: string | null;
  quantidade: number;
}

export interface EnvioHojeResumo {
  status: string;
  enviadoEm: string;
}

export interface EnvioIncertoResumo {
  id: string;
  campanhaId: string;
  empresa: string;
  em: string;
}

export interface EnvioNaFilaResumo {
  campanhaId: string;
}

export interface EnvioCampanhaResumo {
  campanhaId: string;
  status: string;
}

export interface RespostaNovaResumo {
  id: string;
  empresa: string;
  texto: string;
  em: string;
}

export interface DadosResumoPainel {
  hoje: string;
  estadoAquecimento: EstadoAquecimento | null;
  campanhas: readonly CampanhaResumo[];
  enviosHoje: readonly EnvioHojeResumo[];
  enviosNaFila: readonly EnvioNaFilaResumo[];
  enviosIncerto: readonly EnvioIncertoResumo[];
  enviosCampanhasPausadas: readonly EnvioCampanhaResumo[];
  respostasNovas: readonly RespostaNovaResumo[];
}

const MOTIVO_PAUSA_PADRAO = 'Pausado por você';
const LIMITE_PENDENCIAS_RESPOSTA = 20;

/** Monta o resumo do painel a partir das linhas já lidas do banco. */
export function montarResumoPainel(dados: DadosResumoPainel): ResumoPainel {
  const campanhasComNaFila = new Set(dados.enviosNaFila.map((envio) => envio.campanhaId));
  const nomesDeCampanha = new Map(dados.campanhas.map((campanha) => [campanha.id, campanha.nome]));

  const enviadasHoje = dados.enviosHoje.filter(
    (envio) => ehEnviado(envio.status) && diaEmBrasilia(envio.enviadoEm) === dados.hoje,
  ).length;

  const limiteHoje =
    dados.estadoAquecimento === null
      ? LIMITE_META_24H
      : Math.min(
          LIMITE_META_24H,
          resumirAquecimento(dados.estadoAquecimento, dados.hoje).limiteDiario,
        );

  let estado: EstadoEnvio = 'parado';
  if (
    dados.campanhas.some(
      (campanha) => campanha.status === 'ativa' && campanhasComNaFila.has(campanha.id),
    )
  ) {
    estado = 'enviando';
  } else if (dados.campanhas.some((campanha) => campanha.status === 'pausada')) {
    estado = 'pausado';
  }

  const enviadasPorCampanha = new Map<string, number>();
  for (const envio of dados.enviosCampanhasPausadas) {
    if (!ehEnviado(envio.status)) continue;
    enviadasPorCampanha.set(envio.campanhaId, (enviadasPorCampanha.get(envio.campanhaId) ?? 0) + 1);
  }

  const pendencias: Pendencia[] = [];

  for (const envio of dados.enviosIncerto) {
    pendencias.push({
      tipo: 'envio_incerto',
      envioId: envio.id,
      empresa: envio.empresa,
      campanha: nomesDeCampanha.get(envio.campanhaId) ?? '',
      em: envio.em,
    });
  }

  for (const campanha of dados.campanhas) {
    if (campanha.status !== 'pausada' || !campanhasComNaFila.has(campanha.id)) continue;
    const avisoPausa = campanha.avisoPausa?.trim() || null;
    pendencias.push({
      tipo: 'campanha_pausada',
      campanhaId: campanha.id,
      campanha: campanha.nome,
      motivo: avisoPausa ?? MOTIVO_PAUSA_PADRAO,
      avisoPausa,
      enviadas: enviadasPorCampanha.get(campanha.id) ?? 0,
      total: campanha.quantidade,
    });
  }

  const respostasOrdenadas = [...dados.respostasNovas].sort((a, b) => {
    const diferenca = Date.parse(b.em) - Date.parse(a.em);
    return Number.isNaN(diferenca) || diferenca === 0 ? b.em.localeCompare(a.em) : diferenca;
  });
  for (const resposta of respostasOrdenadas.slice(0, LIMITE_PENDENCIAS_RESPOSTA)) {
    pendencias.push({
      tipo: 'resposta_nova',
      respostaId: resposta.id,
      empresa: resposta.empresa,
      texto: resposta.texto,
      em: resposta.em,
    });
  }

  return {
    estado,
    enviadasHoje,
    limiteHoje,
    respostasNovas: dados.respostasNovas.length,
    pendencias,
  };
}

interface LinhaCampanha {
  id: string;
  nome: string;
  status: string;
  aviso_pausa: string | null;
  quantidade: number;
}

interface LinhaEnvioHoje {
  status: string;
  enviado_em: string;
}

interface LinhaEnvioIncerto {
  id: string;
  campanha_id: string;
  razao_social: string;
  atualizado_em: string;
}

interface LinhaEnvioNaFila {
  campanha_id: string;
}

interface LinhaEnvioPausado {
  campanha_id: string;
  status: string;
}

interface LinhaRespostaNova {
  id: string;
  razao_social: string;
  texto: string;
  recebida_em: string;
}

async function lerCampanhas(
  supabase: ReturnType<typeof createAdminClient>,
  contaId: string,
): Promise<CampanhaResumo[]> {
  const linhas = await lerTodasAsPaginas<LinhaCampanha>('as campanhas', (de, ate) =>
    supabase
      .from('campanhas')
      .select('id,nome,status,aviso_pausa,quantidade')
      .eq('conta_id', contaId)
      .order('id')
      .range(de, ate),
  );
  return linhas.map((linha) => ({
    id: linha.id,
    nome: linha.nome,
    status: linha.status,
    avisoPausa: linha.aviso_pausa ?? null,
    quantidade: linha.quantidade,
  }));
}

async function lerEnviosHoje(
  supabase: ReturnType<typeof createAdminClient>,
  contaId: string,
  inicio: string,
  fim: string,
): Promise<EnvioHojeResumo[]> {
  const linhas = await lerTodasAsPaginas<LinhaEnvioHoje>('os envios de hoje', (de, ate) =>
    supabase
      .from('envios')
      .select('status,enviado_em')
      .eq('conta_id', contaId)
      .in('status', [...STATUS_ENVIADOS])
      .gte('enviado_em', inicio)
      .lt('enviado_em', fim)
      .order('id')
      .range(de, ate),
  );
  return linhas.map((linha) => ({ status: linha.status, enviadoEm: linha.enviado_em }));
}

async function lerEnviosNaFila(
  supabase: ReturnType<typeof createAdminClient>,
  contaId: string,
): Promise<EnvioNaFilaResumo[]> {
  const linhas = await lerTodasAsPaginas<LinhaEnvioNaFila>('os envios na fila', (de, ate) =>
    supabase
      .from('envios')
      .select('campanha_id')
      .eq('conta_id', contaId)
      .eq('status', 'na_fila')
      .order('id')
      .range(de, ate),
  );
  return linhas.map((linha) => ({ campanhaId: linha.campanha_id }));
}

async function lerEnviosIncerto(
  supabase: ReturnType<typeof createAdminClient>,
  contaId: string,
): Promise<EnvioIncertoResumo[]> {
  const linhas = await lerTodasAsPaginas<LinhaEnvioIncerto>('os envios incertos', (de, ate) =>
    supabase
      .from('envios')
      .select('id,campanha_id,razao_social,atualizado_em')
      .eq('conta_id', contaId)
      .eq('status', 'incerto')
      .order('atualizado_em', { ascending: false })
      .order('id')
      .range(de, ate),
  );
  return linhas.map((linha) => ({
    id: linha.id,
    campanhaId: linha.campanha_id,
    empresa: linha.razao_social,
    em: linha.atualizado_em,
  }));
}

async function lerEnviosDasCampanhasPausadas(
  supabase: ReturnType<typeof createAdminClient>,
  contaId: string,
  campanhaIds: readonly string[],
): Promise<EnvioCampanhaResumo[]> {
  const resultado: EnvioCampanhaResumo[] = [];
  for (const bloco of emBlocos(campanhaIds)) {
    const linhas = await lerTodasAsPaginas<LinhaEnvioPausado>(
      'os envios das campanhas pausadas',
      (de, ate) =>
        supabase
          .from('envios')
          .select('campanha_id,status')
          .eq('conta_id', contaId)
          .in('campanha_id', bloco)
          .in('status', [...STATUS_ENVIADOS])
          .order('id')
          .range(de, ate),
    );
    for (const linha of linhas) {
      resultado.push({ campanhaId: linha.campanha_id, status: linha.status });
    }
  }
  return resultado;
}

async function lerRespostasNovas(
  supabase: ReturnType<typeof createAdminClient>,
  contaId: string,
): Promise<RespostaNovaResumo[]> {
  const linhas = await lerTodasAsPaginas<LinhaRespostaNova>('as respostas novas', (de, ate) =>
    supabase
      .from('respostas')
      .select('id,razao_social,texto,recebida_em')
      .eq('conta_id', contaId)
      .is('lida_em', null)
      .order('recebida_em', { ascending: false })
      .order('id', { ascending: false })
      .range(de, ate),
  );
  return linhas.map((linha) => ({
    id: linha.id,
    empresa: linha.razao_social,
    texto: linha.texto,
    em: linha.recebida_em,
  }));
}

/**
 * Resumo do painel para a Conta: quanto saiu hoje, o limite do dia, respostas
 * novas e as pendências (incertos, campanhas pausadas com fila e respostas
 * novas). Toda leitura filtra por conta_id; falha de consulta lança para o
 * layout cair no resumo ausente.
 */
export async function obterResumoPainel(
  contaId: string,
  agora: Date = new Date(),
): Promise<ResumoPainel> {
  const supabase = createAdminClient();
  const { hoje, inicio, fim } = janelaDeDiasEmBrasilia(agora, 1);

  const [estadoAquecimento, campanhas, enviosHoje, enviosNaFila, enviosIncerto, respostasNovas] =
    await Promise.all([
      lerEstadoAquecimento(supabase, contaId),
      lerCampanhas(supabase, contaId),
      lerEnviosHoje(supabase, contaId, inicio, fim),
      lerEnviosNaFila(supabase, contaId),
      lerEnviosIncerto(supabase, contaId),
      lerRespostasNovas(supabase, contaId),
    ]);

  const pausadasComFila = new Set(dadosCampanhasPausadasComFila(campanhas, enviosNaFila));
  const enviosCampanhasPausadas =
    pausadasComFila.size > 0
      ? await lerEnviosDasCampanhasPausadas(supabase, contaId, [...pausadasComFila])
      : [];

  return montarResumoPainel({
    hoje,
    estadoAquecimento,
    campanhas,
    enviosHoje,
    enviosNaFila,
    enviosIncerto,
    enviosCampanhasPausadas,
    respostasNovas,
  });
}

function dadosCampanhasPausadasComFila(
  campanhas: readonly CampanhaResumo[],
  enviosNaFila: readonly EnvioNaFilaResumo[],
): string[] {
  const comFila = new Set(enviosNaFila.map((envio) => envio.campanhaId));
  return campanhas
    .filter((campanha) => campanha.status === 'pausada' && comFila.has(campanha.id))
    .map((campanha) => campanha.id);
}
