/**
 * Validação da criação de Campanha, compartilhada entre o formulário
 * (navegador) e a rota de API (servidor). A regra de produto inviolável
 * "primeiro contato só por modelo aprovado; o painel não envia texto
 * livre" aparece aqui: só balões com modelo aprovado próprio podem ser
 * escolhidos (hoje, só o 1º balão de cada modelo é submetido à Meta —
 * ver lib/modelos/servico.ts).
 */

import { LIMITE_REGRAS } from './custo';
import { diaIsoEmBrasilia, diaIsoValido } from './ritmo';

export const RITMO_PADRAO = { dias: 3, empresasPorDia: 85 } as const;
export const MAX_DIAS_INICIO = 60;

export interface EntradaCampanha {
  nome?: string;
  listaId: string;
  modeloId: string;
  /** Balões escolhidos (ex.: [1] ou [1, 2]). */
  baloes: number[];
  quantidade: number;
  dias: number;
  empresasPorDia: number;
  /** Dia de calendário em Brasília (`AAAA-MM-DD`) em que o envio começa. */
  inicioEm?: string;
}

export interface CampanhaValidada {
  nome: string;
  listaId: string;
  modeloId: string;
  baloes: number[];
  quantidade: number;
  dias: number;
  empresasPorDia: number;
  inicioEm?: string;
}

export type ResultadoValidacaoCampanha =
  { ok: true; valor: CampanhaValidada } | { ok: false; erros: string[] };

/**
 * Balões de um modelo que têm modelo aprovado próprio e podem sair numa
 * campanha. Só o 1º balão é submetido à Meta como modelo; o 2º e o 3º
 * ficam guardados no cadastro (sem template aprovado), por isso são
 * mostrados desabilitados no painel.
 */
export function baloesAprovadosDoModelo(modelo: {
  balao2: string | null;
  balao3: string | null;
}): number[] {
  void modelo;
  return [1];
}

function diferencaEmDias(de: string, ate: string): number {
  const [anoDe, mesDe, diaDe] = de.split('-').map(Number) as [number, number, number];
  const [anoAte, mesAte, diaAte] = ate.split('-').map(Number) as [number, number, number];
  return Math.round(
    (Date.UTC(anoAte, mesAte - 1, diaAte) - Date.UTC(anoDe, mesDe - 1, diaDe)) / 86_400_000,
  );
}

export function validarCampanha(
  entrada: EntradaCampanha,
  agora: Date = new Date(),
): ResultadoValidacaoCampanha {
  const erros: string[] = [];

  const listaId = entrada.listaId.trim();
  if (listaId.length === 0) erros.push('Escolha a lista da campanha.');
  const modeloId = entrada.modeloId.trim();
  if (modeloId.length === 0) erros.push('Escolha o modelo da campanha.');

  const nome = (entrada.nome ?? '').trim();

  const baloes = [...new Set(entrada.baloes)].sort((a, b) => a - b);
  if (baloes.length === 0 || baloes.some((b) => b < 1 || b > 3)) {
    erros.push('Escolha os balões da campanha (1º, 2º e/ou 3º).');
  } else {
    if (baloes[0] !== 1) {
      erros.push('O 1º balão é obrigatório: o primeiro contato sai pelo modelo aprovado.');
    }
    if (baloes.includes(3) && !baloes.includes(2)) {
      erros.push('O 3º balão só pode sair com o 2º balão junto.');
    }
  }

  const quantidade = entrada.quantidade;
  if (!Number.isInteger(quantidade) || quantidade < 1) {
    erros.push('Informe a quantidade de empresas (de 1 a 250).');
  } else if (quantidade > LIMITE_REGRAS) {
    erros.push(`A rodada tem no máximo ${LIMITE_REGRAS} empresas: você pediu ${quantidade}.`);
  }

  const dias = entrada.dias;
  if (!Number.isInteger(dias) || dias < 1) {
    erros.push('Informe em quantos dias a rodada se divide (no mínimo 1).');
  }
  const empresasPorDia = entrada.empresasPorDia;
  if (!Number.isInteger(empresasPorDia) || empresasPorDia < 1) {
    erros.push('Informe quantas empresas saem por dia (no mínimo 1).');
  }
  if (
    Number.isInteger(quantidade) &&
    quantidade >= 1 &&
    Number.isInteger(dias) &&
    dias >= 1 &&
    Number.isInteger(empresasPorDia) &&
    empresasPorDia >= 1 &&
    dias * empresasPorDia < quantidade
  ) {
    erros.push(
      `${dias} dia(s) a ${empresasPorDia} por dia comportam ${dias * empresasPorDia} empresas, ` +
        `menos que as ${quantidade} pedidas. Aumente os dias ou as empresas por dia.`,
    );
  }

  const inicioEm = entrada.inicioEm;
  if (inicioEm !== undefined) {
    if (!diaIsoValido(inicioEm)) {
      erros.push('Informe a data de início no formato AAAA-MM-DD.');
    } else {
      const diasAFrente = diferencaEmDias(diaIsoEmBrasilia(agora), inicioEm);
      if (diasAFrente < 0) {
        erros.push('A data de início não pode estar no passado.');
      } else if (diasAFrente > MAX_DIAS_INICIO) {
        erros.push(`A data de início pode ser no máximo ${MAX_DIAS_INICIO} dias à frente.`);
      }
    }
  }

  if (erros.length > 0) return { ok: false, erros };
  const valor: CampanhaValidada = {
    nome: nome.length > 0 ? nome : 'Campanha',
    listaId,
    modeloId,
    baloes,
    quantidade,
    dias,
    empresasPorDia,
  };
  if (inicioEm !== undefined) valor.inicioEm = inicioEm;
  return { ok: true, valor };
}

/**
 * Recusa balões sem modelo aprovado próprio para o modelo escolhido.
 * Devolve a lista de balões pedidos que não podem sair.
 */
export function baloesSemModeloAprovado(
  pedidos: readonly number[],
  aprovados: readonly number[],
): number[] {
  return pedidos.filter((balao) => !aprovados.includes(balao));
}

/**
 * Primeiro contato só por modelo aprovado. O Modelo simulado no sandbox
 * nunca passou pela Meta: só dispara no Modo sandbox.
 */
export function modeloPodeDisparar(
  modelo: { status: string; simulado: boolean },
  modo: 'sandbox' | 'producao',
): boolean {
  if (modelo.simulado) return modo === 'sandbox';
  return modelo.status === 'aprovado';
}
