/**
 * Autorização do pedido do pg_cron ao painel (POST /api/fila/processar).
 * O cron manda o segredo no cabeçalho x-fila-segredo (env FILA_SEGREDO);
 * sem ele, nada é processado. Comparação em tempo constante.
 */

import { timingSafeEqual } from 'node:crypto';
import { ErroQualidadeIndisponivel } from '../protecoes/qualidade';
import type { ResumoProcessamento } from './processar';

export const CABECALHO_SEGREDO_FILA = 'x-fila-segredo';

export function segredoConfere(informado: string | null, esperado: string | undefined): boolean {
  if (!esperado || !informado) return false;
  const a = Buffer.from(informado);
  const b = Buffer.from(esperado);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export interface RespostaPedidoFila {
  status: number;
  corpo: { ok: boolean; erro?: string } & Partial<ResumoProcessamento>;
}

/** O canal do WhatsApp não sobe (variável ausente ou inválida): nada sai. */
export class ErroFilaNaoConfigurada extends Error {
  override name = 'ErroFilaNaoConfigurada';
}

/** Cria o canal ou recusa o lote com o motivo, que não carrega segredo. */
export function canalConfigurado<T>(criar: () => T): T {
  try {
    return criar();
  } catch (causa) {
    const motivo = causa instanceof Error ? causa.message : 'erro desconhecido';
    throw new ErroFilaNaoConfigurada(`Canal do WhatsApp não configurado: ${motivo}`, {
      cause: causa,
    });
  }
}

/** Atende o pedido do cron: confere o segredo e processa o lote devido. */
export async function atenderPedidoFila(entrada: {
  segredoInformado: string | null;
  segredoEsperado: string | undefined;
  processar: () => Promise<ResumoProcessamento>;
}): Promise<RespostaPedidoFila> {
  if (!entrada.segredoEsperado) {
    return {
      status: 503,
      corpo: {
        ok: false,
        erro: 'Fila não configurada: defina FILA_SEGREDO no painel (e o mesmo valor no banco, para o pg_cron).',
      },
    };
  }
  if (!segredoConfere(entrada.segredoInformado, entrada.segredoEsperado)) {
    return { status: 401, corpo: { ok: false, erro: 'Segredo da fila inválido.' } };
  }
  try {
    const resumo = await entrada.processar();
    return { status: 200, corpo: { ok: true, ...resumo } };
  } catch (erro) {
    if (erro instanceof ErroFilaNaoConfigurada || erro instanceof ErroQualidadeIndisponivel) {
      return { status: 503, corpo: { ok: false, erro: erro.message } };
    }
    throw erro;
  }
}
