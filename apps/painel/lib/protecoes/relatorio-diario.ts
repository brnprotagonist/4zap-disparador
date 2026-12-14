/**
 * Relatório diário da aba Número (spec: entregues, lidas, respostas,
 * saídas e qualidade). Agregação pura sobre as linhas já lidas do banco:
 * envios (status entregue/lida/respondida contam como entregues;
 * lida/respondida contam como lidas), respostas recebidas e entradas em
 * "não aceitou contato" (as saídas). A qualidade é a leitura corrente
 * aplicada ao dia de hoje; dias sem leitura ficam `desconhecida`, salvo
 * mapa explícito por dia.
 */

import type { Qualidade } from './qualidade';

export interface EnvioParaRelatorio {
  status: string;
  enviadoEm: string | null;
  atualizadoEm?: string | null;
}

export interface RespostaParaRelatorio {
  recebidaEm: string;
}

export interface SaidaParaRelatorio {
  criadoEm: string;
}

export interface LinhaRelatorioDiario {
  /** Dia `YYYY-MM-DD` (UTC). */
  data: string;
  entregues: number;
  lidas: number;
  respostas: number;
  saidas: number;
  qualidade: Qualidade;
}

const ENTREGUES = new Set(['entregue', 'lida', 'respondida']);
const LIDAS = new Set(['lida', 'respondida']);

function diaDe(instante: string | null | undefined): string | null {
  if (!instante) return null;
  const dia = instante.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : null;
}

export function agruparRelatorioDiario(entrada: {
  envios: readonly EnvioParaRelatorio[];
  respostas: readonly RespostaParaRelatorio[];
  saidas: readonly SaidaParaRelatorio[];
  qualidadePorDia?: Readonly<Record<string, Qualidade>>;
  qualidadeAtual?: Qualidade;
  hoje?: string;
}): LinhaRelatorioDiario[] {
  const porDia = new Map<string, LinhaRelatorioDiario>();
  const linha = (data: string): LinhaRelatorioDiario => {
    let atual = porDia.get(data);
    if (!atual) {
      atual = {
        data,
        entregues: 0,
        lidas: 0,
        respostas: 0,
        saidas: 0,
        qualidade:
          entrada.qualidadePorDia?.[data] ??
          (entrada.hoje !== undefined && data === entrada.hoje
            ? (entrada.qualidadeAtual ?? 'desconhecida')
            : 'desconhecida'),
      };
      porDia.set(data, atual);
    }
    return atual;
  };

  for (const envio of entrada.envios) {
    const data = diaDe(envio.enviadoEm) ?? diaDe(envio.atualizadoEm);
    if (data === null) continue;
    if (ENTREGUES.has(envio.status)) linha(data).entregues += 1;
    if (LIDAS.has(envio.status)) linha(data).lidas += 1;
  }
  for (const resposta of entrada.respostas) {
    const data = diaDe(resposta.recebidaEm);
    if (data !== null) linha(data).respostas += 1;
  }
  for (const saida of entrada.saidas) {
    const data = diaDe(saida.criadoEm);
    if (data !== null) linha(data).saidas += 1;
  }

  return [...porDia.values()].sort((a, b) => (a.data < b.data ? 1 : -1));
}
