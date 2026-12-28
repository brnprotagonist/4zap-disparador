/**
 * Helpers puros do pop-up de detalhe: envios por dia (em Brasília) e o
 * resumo por status que a tela antiga já mostrava.
 */

import { diaIsoEmBrasilia } from './ritmo';
import { ROTULOS_STATUS_ENVIO, type EnvioGuardado, type StatusEnvio } from './tipos';

export interface DiaDeEnvios {
  dia: string;
  total: number;
}

/** Quantos Envios cada dia de Brasília recebe, em ordem de dia. */
export function contarEnviosPorDia(
  envios: readonly Pick<EnvioGuardado, 'agendadoPara'>[],
): DiaDeEnvios[] {
  const contagem = new Map<string, number>();
  for (const envio of envios) {
    const instante = new Date(envio.agendadoPara);
    if (Number.isNaN(instante.getTime())) continue;
    const dia = diaIsoEmBrasilia(instante);
    contagem.set(dia, (contagem.get(dia) ?? 0) + 1);
  }
  return [...contagem.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dia, total]) => ({ dia, total }));
}

const STATUS_RESUMIDOS_ACIMA: ReadonlySet<StatusEnvio> = new Set<StatusEnvio>([
  'na_fila',
  'enviada',
  'entregue',
  'lida',
  'respondida',
  'falhou',
]);

/** Há status com contagem que as linhas acima do detalhe não mostram (ex.: incerto, cancelada)? */
export function temStatusForaDoResumo(
  enviosPorStatus: Partial<Record<StatusEnvio, number>>,
): boolean {
  return (Object.keys(ROTULOS_STATUS_ENVIO) as StatusEnvio[]).some(
    (status) => !STATUS_RESUMIDOS_ACIMA.has(status) && (enviosPorStatus[status] ?? 0) > 0,
  );
}

/** Ex.: "Na fila: 2 · Enviada: 3"; vazio quando não há contagem. */
export function resumoEnviosPorStatus(
  enviosPorStatus: Partial<Record<StatusEnvio, number>>,
): string {
  return (Object.keys(ROTULOS_STATUS_ENVIO) as StatusEnvio[])
    .filter((status) => (enviosPorStatus[status] ?? 0) > 0)
    .map((status) => `${ROTULOS_STATUS_ENVIO[status]}: ${enviosPorStatus[status]}`)
    .join(' · ');
}
