const FUSO_BRASILIA_IANA = 'America/Sao_Paulo';

const FORMATO_HORA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO_BRASILIA_IANA,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const FORMATO_DIA = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO_BRASILIA_IANA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function diaEmBrasilia(instante: string): string | null {
  const data = new Date(instante);
  if (Number.isNaN(data.getTime())) return null;
  return FORMATO_DIA.format(data);
}

/** Hora curta de Brasília, como no desenho: `13h25`; `—` quando falta ou é inválida. */
export function horaEmBrasilia(instante: string | null | undefined): string {
  if (!instante) return '—';
  const data = new Date(instante);
  if (Number.isNaN(data.getTime())) return '—';
  const partes = FORMATO_HORA.formatToParts(data);
  const hora = partes.find((parte) => parte.type === 'hour')?.value ?? '';
  const minuto = partes.find((parte) => parte.type === 'minute')?.value ?? '';
  if (!hora || !minuto) return '—';
  return `${Number(hora)}h${minuto.padStart(2, '0')}`;
}

/** Data e hora completas de Brasília; `—` quando falta ou é inválida. */
export function dataHoraEmBrasilia(instante: string | null | undefined): string {
  if (!instante) return '—';
  const data = new Date(instante);
  if (Number.isNaN(data.getTime())) return '—';
  return data.toLocaleString('pt-BR', { timeZone: FUSO_BRASILIA_IANA });
}

/** `Hoje`, `Ontem` ou `dd/mm` no fuso de Brasília, comparando com `hoje` (AAAA-MM-DD). */
export function rotuloDoDiaEmBrasilia(instante: string, hoje: string): string {
  const dia = diaEmBrasilia(instante);
  if (!dia) return '—';
  if (dia === hoje) return 'Hoje';
  const referencia = new Date(`${hoje}T12:00:00Z`);
  referencia.setUTCDate(referencia.getUTCDate() - 1);
  if (dia === referencia.toISOString().slice(0, 10)) return 'Ontem';
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}
