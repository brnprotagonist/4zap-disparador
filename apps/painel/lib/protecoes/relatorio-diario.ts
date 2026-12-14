/**
 * Relatório diário da aba Número (spec: entregues, lidas, respostas,
 * saídas e qualidade). O dia é o de Brasília. Entregue inclui lida e
 * respondida; lida inclui respondida. Saída é uma entrada em "não aceitou
 * contato". A Qualidade vem do histórico diário (qualidade_numero_diaria).
 */

import type { Qualidade } from '@4zap/whatsapp';

export interface EnvioParaRelatorio {
  status: string;
  enviadoEm: string | null;
}

export interface LinhaRelatorioDiario {
  /** Dia `AAAA-MM-DD` em Brasília. */
  data: string;
  entregues: number;
  lidas: number;
  respostas: number;
  saidas: number;
  qualidade: Qualidade;
}

const ENTREGUES = new Set(['entregue', 'lida', 'respondida']);
const LIDAS = new Set(['lida', 'respondida']);

const FORMATO_DIA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function diaEmBrasilia(instante: string | Date): string | null {
  const data = instante instanceof Date ? instante : new Date(instante);
  if (Number.isNaN(data.getTime())) return null;
  return FORMATO_DIA.format(data);
}

export function agruparRelatorioDiario(entrada: {
  envios: readonly EnvioParaRelatorio[];
  respostasRecebidasEm: readonly string[];
  saidasCriadasEm: readonly string[];
  qualidadePorDia: Readonly<Record<string, Qualidade>>;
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
        qualidade: entrada.qualidadePorDia[data] ?? 'desconhecida',
      };
      porDia.set(data, atual);
    }
    return atual;
  };

  for (const data of Object.keys(entrada.qualidadePorDia)) linha(data);
  for (const envio of entrada.envios) {
    const data = envio.enviadoEm === null ? null : diaEmBrasilia(envio.enviadoEm);
    if (data === null) continue;
    if (ENTREGUES.has(envio.status)) linha(data).entregues += 1;
    if (LIDAS.has(envio.status)) linha(data).lidas += 1;
  }
  for (const recebidaEm of entrada.respostasRecebidasEm) {
    const data = diaEmBrasilia(recebidaEm);
    if (data !== null) linha(data).respostas += 1;
  }
  for (const criadoEm of entrada.saidasCriadasEm) {
    const data = diaEmBrasilia(criadoEm);
    if (data !== null) linha(data).saidas += 1;
  }

  return [...porDia.values()].sort((a, b) => (a.data < b.data ? 1 : -1));
}
