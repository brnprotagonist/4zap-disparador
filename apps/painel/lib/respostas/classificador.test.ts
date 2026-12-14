import { describe, expect, it, vi } from 'vitest';
import {
  classificarResposta,
  ehRotuloOptOut,
  ErroClassificadorResposta,
  TEMPO_LIMITE_CLASSIFICADOR_MS,
  estimarCustoClassificadorUsd,
  validarRotuloResposta,
} from './classificador';
import respostaOutro from './test/fixtures/ia-outro.json' with { type: 'json' };
import respostaSair from './test/fixtures/ia-sair.json' with { type: 'json' };

function criarFetchEspiao(corpo: unknown) {
  const chamadas: Array<{ url: string; init?: RequestInit | undefined }> = [];
  const buscar = vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url, init });
    return new Response(JSON.stringify(corpo), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  return { buscar, chamadas };
}

function corpoDaChamada(chamadas: Array<{ init?: RequestInit | undefined }>) {
  const init = chamadas[0]?.init;
  if (!init?.body) throw new Error('chamada sem corpo');
  return JSON.parse(String(init.body)) as Record<string, unknown>;
}

describe('classificarResposta', () => {
  it('marca "sair" com sessão, raciocínio off, saída pequena e custo do list_cost', async () => {
    const { buscar, chamadas } = criarFetchEspiao(respostaSair);
    const resultado = await classificarResposta('sair', {
      chaveApi: 'chave-de-teste',
      sessao: 'sessao-de-teste',
      buscar,
    });

    expect(resultado.rotulo).toBe('sair');
    expect(ehRotuloOptOut(resultado.rotulo)).toBe(true);
    expect(resultado.custoUsd).toBe(0.00003);

    expect(chamadas[0]?.url).toBe('https://opencode.ai/zen/go/v1/chat/completions');
    const headers = chamadas[0]?.init?.headers as Record<string, string>;
    expect(headers['x-opencode-session']).toBe('sessao-de-teste');
    expect(headers.Authorization).toBe('Bearer chave-de-teste');
    const corpo = corpoDaChamada(chamadas);
    expect(corpo.model).toBe('deepseek-v4.1-flash');
    expect(corpo.max_tokens).toBe(50);
    expect(corpo.thinking).toEqual({ type: 'disabled' });
  });

  it('marca "outro" e estima o custo pelos tokens quando não há list_cost', async () => {
    const { buscar } = criarFetchEspiao(respostaOutro);
    const resultado = await classificarResposta('qual o preço?', {
      chaveApi: 'chave-de-teste',
      buscar,
    });
    expect(resultado.rotulo).toBe('outro');
    expect(ehRotuloOptOut(resultado.rotulo)).toBe(false);
    expect(resultado.custoUsd).toBeCloseTo(estimarCustoClassificadorUsd(160, 11));
    expect(resultado.custoUsd).toBeGreaterThan(0);
    expect(resultado.custoUsd).toBeLessThan(0.001);
  });

  it('lança quando o custo devolvido passa do teto', async () => {
    const caro = { ...respostaSair, opencode: { list_cost: 0.02 } };
    const { buscar } = criarFetchEspiao(caro);
    await expect(classificarResposta('sair', { chaveApi: 'x', buscar })).rejects.toThrow(/teto/);
  });

  it('texto vazio vira "outro" sem chamar a rede', async () => {
    const { buscar, chamadas } = criarFetchEspiao(respostaSair);
    const resultado = await classificarResposta('   ', { chaveApi: 'x', buscar });
    expect(resultado.rotulo).toBe('outro');
    expect(resultado.custoUsd).toBe(0);
    expect(chamadas).toHaveLength(0);
  });

  it('sem chave de API falha antes da rede', async () => {
    const { buscar, chamadas } = criarFetchEspiao(respostaSair);
    await expect(classificarResposta('sair', { chaveApi: '', buscar })).rejects.toThrow(
      /OPENCODE_GO_API_KEY/,
    );
    expect(chamadas).toHaveLength(0);
  });
});

describe('classificarResposta: tempo e tamanho da entrada', () => {
  it('desiste quando a IA não responde no tempo limite', async () => {
    const buscar = vi.fn(
      (url: string, init?: RequestInit) =>
        new Promise<Response>((resolver, rejeitar) => {
          void url;
          void resolver;
          init?.signal?.addEventListener('abort', () => rejeitar(init.signal?.reason));
        }),
    );
    await expect(
      classificarResposta('sair', { chaveApi: 'x', buscar, tempoLimiteMs: 20 }),
    ).rejects.toBeInstanceOf(ErroClassificadorResposta);
  });

  it('usa 5 s por padrão e manda só os primeiros 500 caracteres', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const { buscar, chamadas } = criarFetchEspiao(respostaOutro);
    const longo = `não tenho interesse ${'x'.repeat(4000)}`;
    await classificarResposta(longo, { chaveApi: 'x', buscar });
    expect(timeout).toHaveBeenCalledWith(TEMPO_LIMITE_CLASSIFICADOR_MS);
    expect(TEMPO_LIMITE_CLASSIFICADOR_MS).toBe(5000);
    expect(chamadas[0]?.init?.signal).toBeInstanceOf(AbortSignal);
    const mensagens = corpoDaChamada(chamadas).messages as Array<{ role: string; content: string }>;
    const doUsuario = mensagens.find((m) => m.role === 'user')?.content ?? '';
    expect(doUsuario).toHaveLength(500);
    expect(longo.startsWith(doUsuario)).toBe(true);
    timeout.mockRestore();
  });
});

describe('validarRotuloResposta', () => {
  it('aceita as formas com e sem acento dos rótulos de saída', () => {
    expect(validarRotuloResposta({ rotulo: 'não tenho interesse' })).toBe('nao_tenho_interesse');
    expect(validarRotuloResposta({ rotulo: 'NAO_TENHO_INTERESSE' })).toBe('nao_tenho_interesse');
    expect(validarRotuloResposta({ rotulo: 'parar' })).toBe('parar');
    expect(validarRotuloResposta('sair')).toBe('sair');
    expect(validarRotuloResposta({ rotulo: 'quero o catálogo' })).toBe('outro');
    expect(validarRotuloResposta({})).toBe('outro');
  });
});
