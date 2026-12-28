import 'server-only';

import { CUSTO_POR_BALAO_CENTAVOS, categoriaDoCusto } from '../campanhas/custo';
import { createAdminClient } from '@/lib/supabase/server-admin';
import { janelaDeDiasEmBrasilia } from './datas';
import { ehEntregue, ehEnviado, ehLida, STATUS_ENVIADOS } from './envio-status';
import { emBlocos, lerTodasAsPaginas } from './paginacao';

export type PeriodoMetricas = 'hoje' | '7' | '30';

export interface Metricas {
  enviadas: number;
  entregues: number;
  lidas: number;
  respostas: number;
  gastoCentavos: number;
  custoPorEnvioCentavos: number | null;
}

export interface EnvioParaMetrica {
  id: string;
  campanhaId: string;
  status: string;
}

export interface CampanhaParaMetrica {
  id: string;
  modeloId: string;
}

export interface ModeloParaMetrica {
  id: string;
  categoria: string;
  categoriaAprovada: string | null;
}

export interface RespostaParaMetrica {
  envioId: string | null;
}

export interface EntradaMetricas {
  envios: readonly EnvioParaMetrica[];
  campanhas: readonly CampanhaParaMetrica[];
  modelos: readonly ModeloParaMetrica[];
  respostas: readonly RespostaParaMetrica[];
}

const DIAS_POR_PERIODO: Readonly<Record<PeriodoMetricas, number>> = {
  hoje: 1,
  '7': 7,
  '30': 30,
};

/**
 * Agrega as métricas de um período a partir das linhas do banco.
 *
 * - `enviadas`: Envios que saíram (enviada/entregue/lida/respondida).
 * - `entregues`: entregue/lida/respondida.
 * - `lidas`: lida/respondida.
 * - `respostas`: Envios distintos com ao menos uma Resposta ou status respondida.
 * - `gastoCentavos`: um Balão entregue por Envio, pelo preço da categoria
 *   efetiva do Modelo (aprovada pela Meta quando existe).
 * - `custoPorEnvioCentavos`: gasto dividido pelos entregues; nulo sem entregues.
 */
export function agregarMetricas(entrada: EntradaMetricas): Metricas {
  const campanhasPorId = new Map(entrada.campanhas.map((campanha) => [campanha.id, campanha]));
  const modelosPorId = new Map(entrada.modelos.map((modelo) => [modelo.id, modelo]));
  const respostasPorEnvio = new Set(
    entrada.respostas
      .map((resposta) => resposta.envioId)
      .filter((envioId): envioId is string => envioId !== null),
  );

  let enviadas = 0;
  let entregues = 0;
  let lidas = 0;
  let respostas = 0;
  let gastoCentavos = 0;

  for (const envio of entrada.envios) {
    if (!ehEnviado(envio.status)) continue;
    enviadas += 1;

    if (ehEntregue(envio.status)) {
      entregues += 1;
      const campanha = campanhasPorId.get(envio.campanhaId);
      const modelo = campanha ? modelosPorId.get(campanha.modeloId) : undefined;
      const categoria = categoriaDoCusto({
        categoria: modelo?.categoria ?? 'marketing',
        categoriaAprovada: modelo?.categoriaAprovada ?? null,
      });
      gastoCentavos += CUSTO_POR_BALAO_CENTAVOS[categoria];
    }

    if (ehLida(envio.status)) lidas += 1;
    if (envio.status === 'respondida' || respostasPorEnvio.has(envio.id)) respostas += 1;
  }

  return {
    enviadas,
    entregues,
    lidas,
    respostas,
    gastoCentavos,
    custoPorEnvioCentavos: entregues > 0 ? gastoCentavos / entregues : null,
  };
}

interface LinhaEnvio {
  id: string;
  campanha_id: string;
  status: string;
}

interface LinhaCampanha {
  id: string;
  modelo_id: string;
}

interface LinhaModelo {
  id: string;
  categoria: string;
  categoria_aprovada: string | null;
}

interface LinhaResposta {
  id: string;
  envio_id: string | null;
}

async function lerRespostasDosEnvios(
  supabase: ReturnType<typeof createAdminClient>,
  contaId: string,
  envioIds: readonly string[],
): Promise<RespostaParaMetrica[]> {
  const respostas: RespostaParaMetrica[] = [];
  for (const bloco of emBlocos(envioIds)) {
    const linhas = await lerTodasAsPaginas<LinhaResposta>(
      'as respostas dos envios do período',
      (de, ate) =>
        supabase
          .from('respostas')
          .select('id,envio_id')
          .eq('conta_id', contaId)
          .in('envio_id', bloco)
          .order('id')
          .range(de, ate),
    );
    for (const linha of linhas) respostas.push({ envioId: linha.envio_id });
  }
  return respostas;
}

/**
 * Métricas da tela Hoje para a Conta e o período (`hoje`, `7` ou `30` dias,
 * sempre incluindo hoje). O período é o dia de Brasília do `enviado_em`.
 */
export async function obterMetricas(
  contaId: string,
  periodo: PeriodoMetricas,
  agora: Date = new Date(),
): Promise<Metricas> {
  const supabase = createAdminClient();
  const { inicio, fim } = janelaDeDiasEmBrasilia(agora, DIAS_POR_PERIODO[periodo]);

  const linhasEnvios = await lerTodasAsPaginas<LinhaEnvio>('os envios do período', (de, ate) =>
    supabase
      .from('envios')
      .select('id,campanha_id,status')
      .eq('conta_id', contaId)
      .in('status', [...STATUS_ENVIADOS])
      .gte('enviado_em', inicio)
      .lt('enviado_em', fim)
      .order('id')
      .range(de, ate),
  );
  const envios = linhasEnvios.map((linha) => ({
    id: linha.id,
    campanhaId: linha.campanha_id,
    status: linha.status,
  }));
  if (envios.length === 0) {
    return agregarMetricas({ envios: [], campanhas: [], modelos: [], respostas: [] });
  }

  const [linhasCampanhas, linhasModelos, respostas] = await Promise.all([
    lerTodasAsPaginas<LinhaCampanha>('as campanhas', (de, ate) =>
      supabase
        .from('campanhas')
        .select('id,modelo_id')
        .eq('conta_id', contaId)
        .order('id')
        .range(de, ate),
    ),
    lerTodasAsPaginas<LinhaModelo>('os modelos', (de, ate) =>
      supabase
        .from('modelos')
        .select('id,categoria,categoria_aprovada')
        .eq('conta_id', contaId)
        .order('id')
        .range(de, ate),
    ),
    lerRespostasDosEnvios(
      supabase,
      contaId,
      envios.map((envio) => envio.id),
    ),
  ]);

  return agregarMetricas({
    envios,
    campanhas: linhasCampanhas.map((linha) => ({ id: linha.id, modeloId: linha.modelo_id })),
    modelos: linhasModelos.map((linha) => ({
      id: linha.id,
      categoria: linha.categoria,
      categoriaAprovada: linha.categoria_aprovada,
    })),
    respostas,
  });
}
