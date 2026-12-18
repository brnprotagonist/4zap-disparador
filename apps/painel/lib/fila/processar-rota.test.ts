import { describe, expect, it, vi } from 'vitest';
import { configuracaoKapsoDeAmbiente } from '@4zap/whatsapp';
import {
  atenderPedidoFila,
  canalConfigurado,
  ErroFilaNaoConfigurada,
  segredoConfere,
} from './processar-rota';
import type { ResumoProcessamento } from './processar';
import { ErroQualidadeIndisponivel } from '../protecoes/qualidade';

const resumoOk: ResumoProcessamento = {
  reclamados: 2,
  enviadas: 2,
  falharam: 0,
  reagendadas: 0,
  incertos: 0,
  ignoradas: 0,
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

describe('canal não configurado', () => {
  it('KAPSO_MODO ausente vira ErroFilaNaoConfigurada com a mensagem do canal', () => {
    expect(() =>
      canalConfigurado(() => configuracaoKapsoDeAmbiente({ KAPSO_API_KEY: 'chave-secreta' })),
    ).toThrow(ErroFilaNaoConfigurada);
    expect(() =>
      canalConfigurado(() => configuracaoKapsoDeAmbiente({ KAPSO_API_KEY: 'chave-secreta' })),
    ).toThrow(/KAPSO_MODO/);
  });

  it('a rota responde 503 com o motivo, sem segredo, em vez de um resumo zerado', async () => {
    const processar = vi.fn(async () =>
      canalConfigurado(() => {
        configuracaoKapsoDeAmbiente({ KAPSO_API_KEY: 'chave-secreta' });
        return resumoOk;
      }),
    );
    const resposta = await atenderPedidoFila({
      segredoInformado: 'segredo-certo',
      segredoEsperado: 'segredo-certo',
      processar,
    });
    expect(resposta.status).toBe(503);
    expect(resposta.corpo.ok).toBe(false);
    expect(resposta.corpo.erro).toMatch(/canal do WhatsApp não configurado.*KAPSO_MODO/i);
    expect(JSON.stringify(resposta.corpo)).not.toContain('chave-secreta');
    expect(resposta.corpo.enviadas).toBeUndefined();
  });

  it('sem a qualidade do Número em produção, responde 503 e nada sai', async () => {
    const resposta = await atenderPedidoFila({
      segredoInformado: 'segredo-certo',
      segredoEsperado: 'segredo-certo',
      processar: async () => {
        throw new ErroQualidadeIndisponivel('Não foi possível ler a qualidade do Número.');
      },
    });
    expect(resposta.status).toBe(503);
    expect(resposta.corpo.erro).toMatch(/qualidade do Número/);
    expect(resposta.corpo.enviadas).toBeUndefined();
  });

  it('outro erro do processamento continua subindo (500 da rota)', async () => {
    const resposta = atenderPedidoFila({
      segredoInformado: 'segredo-certo',
      segredoEsperado: 'segredo-certo',
      processar: async () => {
        throw new Error('banco fora do ar');
      },
    });
    await expect(resposta).rejects.toThrow('banco fora do ar');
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
