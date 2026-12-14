/**
 * Conversões entre os corpos JSON da Kapso (proxy da Meta) e os tipos
 * próprios do canal. Uso interno do pacote: nada daqui sai no index.
 */

import type { CategoriaModelo, Qualidade, StatusModelo } from './canal.js';

export function ehRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

export function textoDe(valor: unknown): string | undefined {
  return typeof valor === 'string' && valor.length > 0 ? valor : undefined;
}

export function numeroDe(valor: unknown): number | undefined {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : undefined;
}

/** Extrai código e mensagem de um corpo de erro da Kapso/Meta. */
export function extrairErro(corpo: unknown): { codigo?: number; mensagem?: string } {
  if (!ehRegistro(corpo)) return {};
  const erro = corpo.error;
  if (ehRegistro(erro)) {
    const codigo = numeroDe(erro.code);
    const mensagem = textoDe(erro.message);
    return {
      ...(codigo !== undefined ? { codigo } : {}),
      ...(mensagem !== undefined ? { mensagem } : {}),
    };
  }
  const codigoTexto = textoDe(corpo.code);
  const codigoNumerico =
    numeroDe(corpo.code) ?? (codigoTexto !== undefined ? Number(codigoTexto) : undefined);
  const mensagem = textoDe(erro);
  return {
    ...(codigoNumerico !== undefined && Number.isFinite(codigoNumerico)
      ? { codigo: codigoNumerico }
      : {}),
    ...(mensagem !== undefined ? { mensagem } : {}),
  };
}

export function mapearQualidade(bruto: unknown): Qualidade {
  switch (bruto) {
    case 'GREEN':
      return 'verde';
    case 'YELLOW':
      return 'amarela';
    case 'RED':
      return 'vermelha';
    default:
      return 'desconhecida';
  }
}

export function mapearStatusModelo(bruto: unknown): StatusModelo {
  switch (bruto) {
    case 'APPROVED':
      return 'aprovado';
    case 'PENDING':
      return 'pendente';
    case 'REJECTED':
      return 'reprovado';
    default:
      return 'desconhecido';
  }
}

export function mapearCategoria(bruto: unknown): CategoriaModelo {
  switch (bruto) {
    case 'MARKETING':
      return 'marketing';
    case 'UTILITY':
      return 'utilidade';
    case 'AUTHENTICATION':
      return 'autenticacao';
    default:
      return 'desconhecida';
  }
}

export const CATEGORIA_DA_KAPSO: Record<Exclude<CategoriaModelo, 'desconhecida'>, string> = {
  marketing: 'MARKETING',
  utilidade: 'UTILITY',
  autenticacao: 'AUTHENTICATION',
};

export const LIMITE_24H_POR_TIER: Readonly<Record<string, number | null>> = {
  TIER_50: 50,
  TIER_250: 250,
  TIER_1K: 1000,
  TIER_10K: 10000,
  TIER_100K: 100000,
  TIER_UNLIMITED: null,
};

export function contarVariaveisPosicionais(corpo: string): number {
  let maior = 0;
  for (const correspondencia of corpo.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) {
    const n = Number(correspondencia[1]);
    if (Number.isFinite(n) && n > maior) maior = n;
  }
  return maior;
}

export function extrairIdMensagem(corpo: unknown): string | undefined {
  if (!ehRegistro(corpo) || !Array.isArray(corpo.messages)) return undefined;
  const primeira = corpo.messages[0];
  return ehRegistro(primeira) ? textoDe(primeira.id) : undefined;
}
