import { describe, expect, it } from 'vitest';
import { LIMITE_META_24H, restante24h, tamanhoDoLote } from './limite-24h';

describe('limite de 250 empresas diferentes por 24 horas', () => {
  it('o restante é 250 menos os telefones distintos das últimas 24 horas', () => {
    expect(LIMITE_META_24H).toBe(250);
    expect(restante24h(0)).toBe(250);
    expect(restante24h(249)).toBe(1);
    expect(restante24h(250)).toBe(0);
    expect(restante24h(300)).toBe(0);
  });

  it('o lote pedido ao claim é cortado pelo restante', () => {
    expect(tamanhoDoLote(10, 0)).toBe(10);
    expect(tamanhoDoLote(10, 245)).toBe(5);
    expect(tamanhoDoLote(10, 249)).toBe(1);
    expect(tamanhoDoLote(10, 250)).toBe(0);
    expect(tamanhoDoLote(10, 260)).toBe(0);
  });
});
