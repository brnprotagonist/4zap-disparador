/**
 * Limite da Meta para negócio não verificado: 250 empresas diferentes por
 * 24 horas por Número. Quem garante é o claim da fila (migration 0008);
 * aqui o painel nem pede ao banco mais do que o restante.
 */

export const LIMITE_META_24H = 250;

export function restante24h(telefonesDistintos24h: number, limite = LIMITE_META_24H): number {
  return Math.max(limite - Math.max(Math.floor(telefonesDistintos24h), 0), 0);
}

/** Tamanho do lote a pedir ao claim: o pedido, cortado pelo restante das 24 horas. */
export function tamanhoDoLote(
  pedido: number,
  telefonesDistintos24h: number,
  limite = LIMITE_META_24H,
): number {
  return Math.min(Math.max(Math.floor(pedido), 0), restante24h(telefonesDistintos24h, limite));
}
