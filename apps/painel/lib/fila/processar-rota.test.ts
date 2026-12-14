import { describe, expect, it, vi } from 'vitest';
import { atenderPedidoFila, segredoConfere } from './processar-rota';
import type { ResumoProcessamento } from './processar';

const resumoOk: ResumoProcessamento = {
  reclamados: 2,
  enviadas: 2,
  falharam: 0,
  reagendadas: 0,
  ignoradas: 0,
  adiadasLimite24h: 0,
};

describe('atenderPedidoFila', () => {
  it('rejeita pedido sem o segredo da fila', async () => {
    const processar = vi.fn(async () => resumoOk);
    const resposta = await atenderPedidoFila({
      segredoInformado: null,
      segredoEsperado: 'segredo-certo',
      processar,
    });
    expect(resposta.status).toBe(401);
    expect(processar).not.toHaveBeenCalled();
  });

  it('rejeita segredo errado', async () => {
    const processar = vi.fn(async () => resumoOk);
    const resposta = await atenderPedidoFila({
      segredoInformado: 'segredo-errado',
      segredoEsperado: 'segredo-certo',
      processar,
    });
    expect(resposta.status).toBe(401);
    expect(processar).not.toHaveBeenCalled();
  });

  it('com o segredo certo, processa o lote', async () => {
    const processar = vi.fn(async () => resumoOk);
    const resposta = await atenderPedidoFila({
      segredoInformado: 'segredo-certo',
      segredoEsperado: 'segredo-certo',
      processar,
    });
    expect(resposta.status).toBe(200);
    expect(resposta.corpo.enviadas).toBe(2);
    expect(processar).toHaveBeenCalledOnce();
  });

  it('sem FILA_SEGREDO configurado, recusa com 503 em vez de processar', async () => {
    const processar = vi.fn(async () => resumoOk);
    const resposta = await atenderPedidoFila({
      segredoInformado: 'qualquer',
      segredoEsperado: undefined,
      processar,
    });
    expect(resposta.status).toBe(503);
    expect(processar).not.toHaveBeenCalled();
  });
});

describe('segredoConfere', () => {
  it('compara em tempo constante e exige igualdade exata', () => {
    expect(segredoConfere('abc', 'abc')).toBe(true);
    expect(segredoConfere('abc', 'abd')).toBe(false);
    expect(segredoConfere('abc', 'abcd')).toBe(false);
    expect(segredoConfere(null, 'abc')).toBe(false);
  });
});
