/**
 * Feriados nacionais brasileiros: as datas fixas e a Sexta-feira Santa,
 * calculada a partir da Páscoa. Carnaval e Corpus Christi são pontos
 * facultativos, não feriados nacionais.
 */

const FERIADOS_FIXOS: ReadonlySet<string> = new Set([
  '01-01',
  '04-21',
  '05-01',
  '09-07',
  '10-12',
  '11-02',
  '11-15',
  '11-20',
  '12-25',
]);

function chaveDoDia(mes: number, dia: number): string {
  return `${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Domingo de Páscoa no calendário gregoriano (algoritmo de Meeus/Jones/Butcher). */
function pascoa(ano: number): { mes: number; dia: number } {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return { mes, dia };
}

function sextaFeiraSanta(ano: number): { mes: number; dia: number } {
  const { mes, dia } = pascoa(ano);
  const data = new Date(Date.UTC(ano, mes - 1, dia - 2));
  return { mes: data.getUTCMonth() + 1, dia: data.getUTCDate() };
}

export function ehFeriadoNacional(ano: number, mes: number, dia: number): boolean {
  if (FERIADOS_FIXOS.has(chaveDoDia(mes, dia))) return true;
  const sexta = sextaFeiraSanta(ano);
  return sexta.mes === mes && sexta.dia === dia;
}
