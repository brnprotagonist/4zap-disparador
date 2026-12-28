/**
 * Regras puras da tela Número (desenho novo): medidores, stepper de
 * Degraus, Últimos dias, selo de Qualidade e checklist otimista do perfil.
 * Nenhum valor fixo do desenho: tudo vem dos dados das rotas.
 */

import type { Qualidade } from '@4zap/whatsapp';
import { DEGRAUS, type Degrau } from '../aquecimento/trajetoria';
import { LIMITE_KAPSO_MES } from '../campanhas/custo';
import { janelaDeDiasEmBrasilia, type JanelaEmBrasilia } from '../painel/datas';
import {
  ITENS_CHECKLIST_PERFIL,
  type ChaveItemPerfil,
  type ChecklistPerfil,
} from '../protecoes/perfil';
import type { LinhaRelatorioDiario } from '../protecoes/relatorio-diario';
import type { AvaliacaoUsoKapso } from '../protecoes/uso-kapso';
import { LIMITE_META_24H } from '../protecoes/limite-24h';

export const DESCRICAO_NUMERO =
  'Qualidade amarela pausa as campanhas sozinha; vermelha para tudo até você agir. O painel confere a qualidade ao abrir esta aba e antes de cada envio.';

export type TomSelo = 'neutro' | 'marca' | 'sucesso' | 'info' | 'aviso' | 'perigo';

export interface SeloQualidade {
  texto: string;
  tom: TomSelo;
}

/** Selo da Qualidade no cabeçalho, com os tons do desenho. */
export function seloQualidade(qualidade: Qualidade | null): SeloQualidade {
  if (qualidade === 'verde') return { texto: 'Qualidade boa', tom: 'sucesso' };
  if (qualidade === 'amarela') return { texto: 'Qualidade média', tom: 'aviso' };
  if (qualidade === 'vermelha') return { texto: 'Qualidade baixa', tom: 'perigo' };
  return { texto: 'Sem medição', tom: 'neutro' };
}

/** Janela do dia corrente de Brasília (UTC-3), de 00h a 00h do dia seguinte. */
export function janelaDoDiaEmBrasilia(agora: Date): JanelaEmBrasilia {
  return janelaDeDiasEmBrasilia(agora, 1);
}

/** Limite do dia: o Degrau atual; fora do aquecimento, o teto de 250. */
export function limiteDoDiaAtual(degrau: Degrau | null): number {
  return degrau ?? LIMITE_META_24H;
}

export type EstadoFaixaDegrau = 'feito' | 'agora' | 'proximo';

export interface FaixaDegrau {
  /** Número do Degrau no stepper (1 a 4). */
  indice: number;
  valor: Degrau;
  estado: EstadoFaixaDegrau;
  rotulo: 'Feito' | 'Agora' | 'Próximo';
  dataState: 'done' | 'current' | 'todo';
}

const ROTULO_ESTADO: Record<EstadoFaixaDegrau, FaixaDegrau['rotulo']> = {
  feito: 'Feito',
  agora: 'Agora',
  proximo: 'Próximo',
};

const DATA_STATE: Record<EstadoFaixaDegrau, FaixaDegrau['dataState']> = {
  feito: 'done',
  agora: 'current',
  proximo: 'todo',
};

/**
 * Stepper dos Degraus 30, 60, 120 e 250. Fora do aquecimento (sem Degrau
 * atual) o alcançado é o último, como "Agora", e os menores como "Feito".
 */
export function faixasDegrau(degrau: Degrau | null): FaixaDegrau[] {
  const encontrado = degrau === null ? -1 : DEGRAUS.indexOf(degrau);
  const indiceAtual = encontrado < 0 ? DEGRAUS.length - 1 : encontrado;
  return DEGRAUS.map((valor, indice) => {
    const estado: EstadoFaixaDegrau =
      indice < indiceAtual ? 'feito' : indice === indiceAtual ? 'agora' : 'proximo';
    return {
      indice: indice + 1,
      valor,
      estado,
      rotulo: ROTULO_ESTADO[estado],
      dataState: DATA_STATE[estado],
    };
  });
}

export interface Medida {
  /** `null` quando o dado não pôde ser lido. */
  valor: number | null;
  limite: number;
  /** `null` quando não há valor para barrar. */
  porcentagem: number | null;
}

function medida(valor: number | null, limite: number): Medida {
  return {
    valor,
    limite,
    porcentagem: valor === null || limite <= 0 ? null : (valor / limite) * 100,
  };
}

export function medidorHoje(enviadosHoje: number, degrau: Degrau | null): Medida {
  return medida(enviadosHoje, limiteDoDiaAtual(degrau));
}

export function medidor24h(enviados24h: number, limite24h: number): Medida {
  return medida(enviados24h, limite24h);
}

/** Plano do mês da Kapso: mensagens faturáveis de 2.000; sem leitura, fica ausente. */
export function medidorMes(uso: AvaliacaoUsoKapso | null): Medida {
  return medida(uso === null ? null : uso.mensagensFaturaveis, LIMITE_KAPSO_MES);
}

export interface LinhaUltimosDias {
  rotulo: string;
  entregues: number | null;
  lidas: number | null;
  respostas: number | null;
}

/** `AAAA-MM-DD` vira `DD/MM` para a tabela do desenho. */
export function formatarDiaCurto(data: string): string {
  const partes = data.split('-');
  const mes = partes[1];
  const dia = partes[2];
  return mes && dia ? `${dia}/${mes}` : data;
}

function temMovimentoNoDia(linha: LinhaRelatorioDiario): boolean {
  return linha.entregues > 0 || linha.lidas > 0 || linha.respostas > 0 || linha.saidas > 0;
}

/**
 * Card "Últimos dias": Hoje como primeira linha (valores ausentes quando o
 * relatório não tem a linha de hoje) e os últimos quatro dias com movimento.
 */
export function ultimosDias(
  relatorio: readonly LinhaRelatorioDiario[],
  hoje: string,
  quantidade = 4,
): LinhaUltimosDias[] {
  const linhaDeHoje = relatorio.find((linha) => linha.data === hoje);
  const deHoje: LinhaUltimosDias = {
    rotulo: 'Hoje',
    entregues: linhaDeHoje?.entregues ?? null,
    lidas: linhaDeHoje?.lidas ?? null,
    respostas: linhaDeHoje?.respostas ?? null,
  };
  const anteriores = relatorio
    .filter((linha) => linha.data < hoje && temMovimentoNoDia(linha))
    .sort((a, b) => (a.data < b.data ? 1 : -1))
    .slice(0, Math.max(quantidade, 0))
    .map((linha) => ({
      rotulo: formatarDiaCurto(linha.data),
      entregues: linha.entregues,
      lidas: linha.lidas,
      respostas: linha.respostas,
    }));
  return [deHoje, ...anteriores];
}

/** Relatório dos 14 dias, do mais recente ao mais antigo. */
export function relatorioOrdenado(
  relatorio: readonly LinhaRelatorioDiario[],
): readonly LinhaRelatorioDiario[] {
  return [...relatorio].sort((a, b) => (a.data < b.data ? 1 : -1));
}

/** Alterna um item do checklist sem depender do estado capturado no clique. */
export function alternarItemPerfil(
  atual: ChecklistPerfil,
  chave: ChaveItemPerfil,
): ChecklistPerfil {
  return { ...atual, [chave]: !atual[chave] };
}

export function contarItensMarcados(perfil: ChecklistPerfil): number {
  return ITENS_CHECKLIST_PERFIL.filter((item) => perfil[item.chave]).length;
}

/**
 * Falha ao salvar um clique: volta só o item clicado ao valor anterior, e só
 * se ele ainda estiver com o valor que este clique aplicou. Cliques seguintes
 * em outros itens (ou no mesmo) não são sobrescritos.
 */
export function reverterItemSeAinda(
  perfil: ChecklistPerfil,
  chave: ChaveItemPerfil,
  valorAplicado: boolean,
  valorAnterior: boolean,
): ChecklistPerfil {
  if (perfil[chave] !== valorAplicado) return perfil;
  return { ...perfil, [chave]: valorAnterior };
}
