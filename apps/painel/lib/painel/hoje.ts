import { formatarReais } from '../campanhas/custo';
import { hojeEmBrasilia } from './datas';
import type { Metricas, PeriodoMetricas } from './metricas';

const FORMATO_HORA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  hourCycle: 'h23',
});

const DIAS_DA_SEMANA = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
] as const;

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

export const PERIODOS: readonly { valor: PeriodoMetricas; rotulo: string }[] = [
  { valor: 'hoje', rotulo: 'Hoje' },
  { valor: '7', rotulo: '7 dias' },
  { valor: '30', rotulo: '30 dias' },
];

export type Saudacao = 'Bom dia.' | 'Boa tarde.' | 'Boa noite.';

/** Saudação pela hora de Brasília (UTC-3): manhã até 11h59, tarde até 17h59. */
export function saudacaoEmBrasilia(agora: Date = new Date()): Saudacao {
  const hora = Number(FORMATO_HORA.format(agora)) % 24;
  if (hora < 12) return 'Bom dia.';
  if (hora < 18) return 'Boa tarde.';
  return 'Boa noite.';
}

/** Frase ao lado da saudação: zero pendências está em dia; 1 usa o singular. */
export function fraseDePendencias(total: number): string {
  if (total <= 0) return 'Está tudo em dia.';
  if (total === 1) return '1 coisa espera você.';
  return `${total} coisas esperam você.`;
}

/** Data por extenso em Brasília, como no desenho: `Terça, 22 de dezembro`. */
export function formatarDataPorExtenso(dia: string): string {
  const data = new Date(`${dia}T12:00:00Z`);
  if (Number.isNaN(data.getTime())) return '—';
  const semana = DIAS_DA_SEMANA[data.getUTCDay()] ?? '';
  const mes = MESES[data.getUTCMonth()] ?? '';
  return `${semana}, ${data.getUTCDate()} de ${mes}`;
}

export function dataEmBrasilia(agora: Date = new Date()): string {
  return formatarDataPorExtenso(hojeEmBrasilia(agora));
}

export function lerPeriodo(valor: string | string[] | undefined): PeriodoMetricas {
  const bruto = Array.isArray(valor) ? valor[0] : valor;
  if (bruto === '7' || bruto === '30' || bruto === 'hoje') return bruto;
  return 'hoje';
}

/** Percentual arredondado; nulo quando o divisor é zero (valor ausente/indefinido). */
export function percentual(parte: number, total: number): string | null {
  if (!Number.isFinite(parte) || !Number.isFinite(total) || total <= 0) return null;
  return `${Math.round((parte / total) * 100)}%`;
}

export interface MetricaDaTela {
  chave: 'enviadas' | 'entregues' | 'lidas' | 'respostas' | 'gasto';
  rotulo: string;
  valor: string;
  dica: string;
}

export function montarMetricas(entrada: {
  metricas: Metricas;
  periodo: PeriodoMetricas;
  limiteHoje: number | null;
}): MetricaDaTela[] {
  const { metricas, periodo, limiteHoje } = entrada;
  const dicaEnviadas =
    periodo === 'hoje' ? (limiteHoje === null ? '—' : `de ${limiteHoje}`) : 'no período';
  const custoPorEnvio =
    metricas.custoPorEnvioCentavos === null
      ? '—'
      : `${formatarReais(metricas.custoPorEnvioCentavos)} por envio`;

  return [
    {
      chave: 'enviadas',
      rotulo: 'Enviadas',
      valor: String(metricas.enviadas),
      dica: dicaEnviadas,
    },
    {
      chave: 'entregues',
      rotulo: 'Entregues',
      valor: String(metricas.entregues),
      dica: percentual(metricas.entregues, metricas.enviadas) ?? '—',
    },
    {
      chave: 'lidas',
      rotulo: 'Lidas',
      valor: String(metricas.lidas),
      dica: percentual(metricas.lidas, metricas.entregues) ?? '—',
    },
    {
      chave: 'respostas',
      rotulo: 'Respostas',
      valor: String(metricas.respostas),
      dica: percentual(metricas.respostas, metricas.entregues) ?? '—',
    },
    {
      chave: 'gasto',
      rotulo: 'Gasto estimado',
      valor: formatarReais(metricas.gastoCentavos),
      dica: custoPorEnvio,
    },
  ];
}
