/**
 * Funções puras do "Novo disparo": dias de início, prévia do resumo
 * (empresas, ritmo, datas, custo) e o corpo exato enviado a
 * POST /api/campanhas. O corpo e o resumo saem da mesma previsão para
 * não divergirem; "Disparar uma vez" vira dias=1 e empresasPorDia=quantidade.
 */

import { avisoDoDegrau, type ResumoAquecimento } from '../aquecimento/trajetoria';
import {
  calcularCustoPrevisto,
  formatarPrecoPorBalao,
  LIMITE_REGRAS,
  type PrevisaoCusto,
} from './custo';
import { ehFeriadoNacional } from './feriados';
import { plural } from '../painel/plural';
import {
  diaIsoEmBrasilia,
  diaIsoValido,
  inicioDaCampanha,
  proximoInstanteNaJanela,
  resumoDoRitmo,
} from './ritmo';
import type { OpcaoModelo } from './tipos';

export type ModoEnvio = 'prog' | 'unico';

export const MODOS_ENVIO: readonly { valor: ModoEnvio; rotulo: string }[] = [
  { valor: 'prog', rotulo: 'Programar por dias' },
  { valor: 'unico', rotulo: 'Disparar uma vez' },
];

export const DIAS_DE_INICIO = 14;
export const MAX_DIAS_PROGRAMA = 30;

export const EXPLICACAO_BALAO_SEM_MODELO =
  'sem modelo aprovado próprio — este balão ainda não pode ser enviado';

export const DICA_DIAS_UTEIS = 'Só dias úteis, das 9h às 17h';

export const AVISO_SO_PRIMEIRO_BALAO =
  'Só o 1º balão pode sair: os outros ainda não têm modelo aprovado próprio.';

export function modeloAdmiteBalaoExtra(baloesAprovados: readonly number[]): boolean {
  return baloesAprovados.some((balao) => balao >= 2);
}

/** Linha detalhada do custo no resumo do Novo disparo, sem arredondar o preço por balão. */
export function textoDetalheCusto(custo: PrevisaoCusto): string {
  return `${formatarPrecoPorBalao(custo.custoPorBalaoCentavos)} por balão, ${plural(
    custo.quantidade,
    'empresa',
    'empresas',
  )}, ${plural(custo.baloes, 'balão', 'balões')}`;
}

const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

export interface OpcaoDiaInicio {
  dia: string;
  rotulo: string;
}

/** DD/MM de um dia ISO `AAAA-MM-DD`; vazio quando não é uma data ISO. */
export function formatarDiaMes(dia: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return '';
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}

function somarDiasIso(dia: string, quantidade: number): string {
  const [ano, mes, diaDoMes] = dia.split('-').map(Number) as [number, number, number];
  const data = new Date(Date.UTC(ano, mes - 1, diaDoMes + quantidade));
  return `${String(data.getUTCFullYear()).padStart(4, '0')}-${String(data.getUTCMonth() + 1).padStart(2, '0')}-${String(data.getUTCDate()).padStart(2, '0')}`;
}

function diaDaSemana(dia: string): number {
  return new Date(`${dia}T12:00:00Z`).getUTCDay();
}

function ehDiaUtil(dia: string): boolean {
  const semana = diaDaSemana(dia);
  if (semana < 1 || semana > 5) return false;
  const [ano, mes, diaDoMes] = dia.split('-').map(Number) as [number, number, number];
  return !ehFeriadoNacional(ano, mes, diaDoMes);
}

/**
 * Próximos dias úteis (sem feriado nacional) para começar o disparo. Hoje
 * entra enquanto a janela das 9h às 17h ainda não fechou; depois disso (ou
 * em fim de semana/feriado), começa no próximo dia útil.
 */
export function listarDiasDeInicio(
  agora: Date,
  quantidade: number = DIAS_DE_INICIO,
): OpcaoDiaInicio[] {
  const primeiro = diaIsoEmBrasilia(proximoInstanteNaJanela(agora));
  const opcoes: OpcaoDiaInicio[] = [];
  for (let deslocamento = 0; opcoes.length < quantidade && deslocamento < 400; deslocamento += 1) {
    const dia = somarDiasIso(primeiro, deslocamento);
    if (!ehDiaUtil(dia)) continue;
    const semana = diaDaSemana(dia);
    opcoes.push({
      dia,
      rotulo: `${DIAS_SEMANA[semana]}, ${formatarDiaMes(dia)}`,
    });
  }
  return opcoes;
}

/** Modelos que podem sair numa Campanha: só os aprovados pela Meta. */
export function modelosEnviaveis(modelos: readonly OpcaoModelo[]): OpcaoModelo[] {
  return modelos.filter((modelo) => modelo.status === 'aprovado');
}

export interface EntradaPrevisaoDisparo {
  modo: ModoEnvio;
  nome: string;
  listaId: string;
  modeloId: string;
  baloesExtras: readonly number[];
  /** Empresas prontas (Lista limpa) da Lista escolhida. */
  prontas: number;
  /** Teto diário do Número (limitePorDia da API). */
  limitePorDia: number;
  /** Valores crus dos campos, como digitados. */
  porDia: number;
  dias: number;
  total: number;
  inicioEm: string;
  agora: Date;
  modelo: Pick<OpcaoModelo, 'categoria' | 'baloesAprovados'> | null;
}

export interface PrevisaoDisparo {
  ok: boolean;
  motivo: string | null;
  acimaDoLimite: boolean;
  quantidade: number;
  /** Empresas por dia que vão no pedido. */
  porDia: number;
  /** Dias que vão no pedido. */
  dias: number;
  baloes: number[];
  primeiroDia: string;
  ultimoDia: string;
  resumo: string;
  custo: PrevisaoCusto | null;
  custoCentavos: number | null;
  sobra: number;
}

function invalida(acimaDoLimite: boolean, motivo: string, baloes: number[]): PrevisaoDisparo {
  return {
    ok: false,
    motivo,
    acimaDoLimite,
    quantidade: 0,
    porDia: 0,
    dias: 0,
    baloes,
    primeiroDia: '',
    ultimoDia: '',
    resumo: '',
    custo: null,
    custoCentavos: null,
    sobra: 0,
  };
}

function baloesEscolhidos(
  modelo: Pick<OpcaoModelo, 'baloesAprovados'> | null,
  extras: readonly number[],
): number[] {
  const aprovados = modelo?.baloesAprovados ?? [1];
  const escolhidos = [...new Set(extras)]
    .filter((balao) => balao >= 2 && balao <= 3 && aprovados.includes(balao))
    .sort((a, b) => a - b);
  return [1, ...escolhidos];
}

function textoEmpresas(quantidade: number): string {
  return plural(quantidade, 'empresa', 'empresas');
}

/** Trajetória que não começou, etapa inicial ou Número parado. */
export const MOTIVO_SEM_LIMITE =
  'Seu número ainda não pode enviar. Veja o que falta na aba Número.';

/**
 * Calcula o que o resumo mostra e o que o pedido vai levar. Enquanto os
 * campos não permitem calcular custo e datas, `ok` é falso e o botão fica
 * desligado. Passar de `limitePorDia` bloqueia o envio.
 */
export function calcularPrevisaoDisparo(entrada: EntradaPrevisaoDisparo): PrevisaoDisparo {
  const baloes = baloesEscolhidos(entrada.modelo, entrada.baloesExtras);
  const limite = Number.isFinite(entrada.limitePorDia)
    ? Math.max(0, Math.floor(entrada.limitePorDia))
    : 0;

  if (limite < 1) {
    return invalida(true, MOTIVO_SEM_LIMITE, baloes);
  }

  const acimaDoLimite =
    entrada.modo === 'prog'
      ? Number.isFinite(entrada.porDia) && entrada.porDia > limite
      : Number.isFinite(entrada.total) && entrada.total > limite;

  if (acimaDoLimite) {
    return invalida(true, `Até ${limite} por dia no seu número.`, baloes);
  }
  if (!entrada.listaId || !entrada.modeloId || !entrada.modelo) {
    return invalida(false, 'Escolha a mensagem para ver o custo previsto.', baloes);
  }
  if (!Number.isFinite(entrada.prontas) || entrada.prontas < 1) {
    return invalida(false, 'A lista escolhida não tem empresas prontas.', baloes);
  }
  if (!diaIsoValido(entrada.inicioEm)) {
    return invalida(false, 'Escolha o dia de início.', baloes);
  }

  let quantidade: number;
  let porDia: number;
  let dias: number;

  if (entrada.modo === 'prog') {
    if (!Number.isInteger(entrada.porDia) || entrada.porDia < 1) {
      return invalida(false, 'Informe de 1 a 30 dias e mensagens por dia válidas.', baloes);
    }
    if (!Number.isInteger(entrada.dias) || entrada.dias < 1 || entrada.dias > MAX_DIAS_PROGRAMA) {
      return invalida(false, `Informe por quantos dias, de 1 a ${MAX_DIAS_PROGRAMA}.`, baloes);
    }
    quantidade = Math.min(
      Math.floor(entrada.prontas),
      entrada.porDia * entrada.dias,
      LIMITE_REGRAS,
    );
    porDia = entrada.porDia;
    dias = entrada.dias;
  } else {
    if (!Number.isInteger(entrada.total) || entrada.total < 1) {
      return invalida(false, 'Informe quantas mensagens serão enviadas.', baloes);
    }
    if (entrada.total > LIMITE_REGRAS) {
      return invalida(
        false,
        `A rodada tem no máximo ${LIMITE_REGRAS} empresas: você pediu ${entrada.total}.`,
        baloes,
      );
    }
    quantidade = Math.min(Math.floor(entrada.prontas), entrada.total);
    porDia = quantidade;
    dias = 1;
  }

  let resumoRitmo: ReturnType<typeof resumoDoRitmo>;
  try {
    resumoRitmo = resumoDoRitmo({
      quantidade,
      empresasPorDia: porDia,
      inicio: inicioDaCampanha(entrada.inicioEm, entrada.agora),
    });
  } catch {
    return invalida(false, 'Não foi possível montar o ritmo do disparo.', baloes);
  }
  if (!resumoRitmo.primeiroDia || !resumoRitmo.ultimoDia) {
    return invalida(false, 'Não foi possível montar o ritmo do disparo.', baloes);
  }

  const custo = calcularCustoPrevisto({
    categoria: entrada.modelo.categoria,
    quantidade,
    baloes: baloes.length,
  });
  const sobra = Math.max(0, Math.floor(entrada.prontas) - quantidade);
  const intervalo =
    resumoRitmo.primeiroDia === resumoRitmo.ultimoDia
      ? formatarDiaMes(resumoRitmo.primeiroDia)
      : `${formatarDiaMes(resumoRitmo.primeiroDia)} a ${formatarDiaMes(resumoRitmo.ultimoDia)}`;
  const resumo =
    entrada.modo === 'prog'
      ? `${textoEmpresas(quantidade)}, ${porDia} por dia, ${intervalo}`
      : `${textoEmpresas(quantidade)} em ${intervalo}${
          sobra > 0 ? `, sobram ${sobra} para depois` : ''
        }`;

  return {
    ok: true,
    motivo: null,
    acimaDoLimite: false,
    quantidade,
    porDia,
    dias,
    baloes,
    primeiroDia: resumoRitmo.primeiroDia,
    ultimoDia: resumoRitmo.ultimoDia,
    resumo,
    custo,
    custoCentavos: custo.totalCentavos,
    sobra,
  };
}

/**
 * Aviso do aquecimento só quando a quantidade digitada é válida (inteiro de
 * 1 até o teto do Número); acima do teto ou inválida, o motivo de bloqueio
 * já explica o limite.
 */
export function avisoDoAquecimento(
  entrada: Pick<EntradaPrevisaoDisparo, 'modo' | 'porDia' | 'total' | 'limitePorDia'>,
  resumo: Pick<ResumoAquecimento, 'etapa' | 'limiteDiario' | 'parado'> | null,
): string | null {
  const valor = entrada.modo === 'prog' ? entrada.porDia : entrada.total;
  const limite = Number.isFinite(entrada.limitePorDia)
    ? Math.max(0, Math.floor(entrada.limitePorDia))
    : 0;
  if (!Number.isInteger(valor) || valor < 1 || limite < 1 || valor > limite) return null;
  return avisoDoDegrau(valor, resumo);
}

export interface PedidoDisparo {
  nome: string;
  listaId: string;
  modeloId: string;
  baloes: number[];
  quantidade: number;
  dias: number;
  empresasPorDia: number;
  inicioEm: string;
}

/**
 * Corpo exato de POST /api/campanhas. Devolve null quando a previsão não
 * está pronta para enviar (inclusive acima de limitePorDia).
 */
export function montarPedidoDisparo(entrada: EntradaPrevisaoDisparo): PedidoDisparo | null {
  const previsao = calcularPrevisaoDisparo(entrada);
  if (!previsao.ok) return null;
  if (!entrada.listaId || !entrada.modeloId) return null;
  return {
    nome: entrada.nome.trim(),
    listaId: entrada.listaId,
    modeloId: entrada.modeloId,
    baloes: previsao.baloes,
    quantidade: previsao.quantidade,
    dias: previsao.dias,
    empresasPorDia: previsao.porDia,
    inicioEm: entrada.inicioEm,
  };
}
