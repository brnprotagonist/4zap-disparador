import { describe, expect, it } from 'vitest';
import {
  ClienteIaFiltros,
  ErroIaFiltros,
  estimarCustoChamadaUsd,
  validarFiltrosDaFrase,
} from '../src/index.js';
import respostaIa from './fixtures/ia-resposta.json' with { type: 'json' };
import { criarFetchEspiao } from './helpers.js';

function corpoDaChamada(chamadas: ReadonlyArray<readonly [string, unknown?]>, indice = 0) {
  const init = chamadas[indice]?.[1] as RequestInit | undefined;
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

describe('ClienteIaFiltros.converter', () => {
  it('converte a frase em CNAEs e cidades com sessão, raciocínio off e limite de saída', async () => {
    const { buscar, chamadas } = criarFetchEspiao(respostaIa);
    const cliente = new ClienteIaFiltros({
      chaveApi: 'chave-de-teste',
      sessao: 'sessao-de-teste',
      buscar,
    });

    const resultado = await cliente.converter('padarias em São Paulo');

    expect(resultado.filtros.cnaes[0]).toEqual({
      codigo: '1091101',
      descricao: 'Fabricação de produtos de panificação industrial',
    });
    expect(resultado.filtros.cidades).toEqual([{ nome: 'São Paulo', uf: 'SP' }]);
    expect(resultado.filtros.situacoes).toEqual(['ativa']);
    expect(resultado.tokensEntrada).toBe(165);
    expect(resultado.tokensSaida).toBe(183);
    expect(resultado.custoEstimadoUsd).toBeCloseTo(estimarCustoChamadaUsd(165, 183));

    const url = String(chamadas[0]?.[0]);
    expect(url).toBe('https://opencode.ai/zen/go/v1/chat/completions');
    const init = chamadas[0]?.[1] as RequestInit;
    const headers = init.headers as Record<string, string>;
    expect(headers['x-opencode-session']).toBe('sessao-de-teste');
    expect(headers.Authorization).toBe('Bearer chave-de-teste');
    const corpo = corpoDaChamada(chamadas);
    expect(corpo.model).toBe('deepseek-v4.1-flash');
    expect(corpo.max_tokens).toBe(300);
    expect(corpo.thinking).toEqual({ type: 'disabled' });
    const mensagens = corpo.messages as Array<{ role: string; content: string }>;
    expect(mensagens[1]?.content).toContain('padarias em São Paulo');
  });

  it('estimativa de custo por chamada fica abaixo do teto para o uso típico', () => {
    // 165 tokens de entrada e 183 de saída (resposta gravada), preço de pico.
    const custo = estimarCustoChamadaUsd(165, 183);
    expect(custo).toBeLessThan(0.001);
    expect(custo).toBeGreaterThan(0);
  });

  it('rejeita resposta sem JSON válido ou sem CNAE válido', async () => {
    const corpoInvalido = {
      choices: [{ message: { role: 'assistant', content: 'não sei' } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    };
    const { buscar } = criarFetchEspiao(corpoInvalido);
    const cliente = new ClienteIaFiltros({ chaveApi: 'x', buscar });
    await expect(cliente.converter('qualquer')).rejects.toBeInstanceOf(ErroIaFiltros);
  });

  it('lança erro quando o custo estimado passa do teto', async () => {
    const corpoCaro = {
      ...respostaIa,
      usage: { prompt_tokens: 100000, completion_tokens: 100000, total_tokens: 200000 },
    };
    const { buscar } = criarFetchEspiao(corpoCaro);
    const cliente = new ClienteIaFiltros({ chaveApi: 'x', buscar, tetoCustoUsd: 0.001 });
    await expect(cliente.converter('padarias')).rejects.toThrow(/teto/);
  });

  it('frase vazia falha antes da rede', async () => {
    const { buscar, chamadas } = criarFetchEspiao(respostaIa);
    const cliente = new ClienteIaFiltros({ chaveApi: 'x', buscar });
    await expect(cliente.converter('  ')).rejects.toThrow(/frase/);
    expect(chamadas).toHaveLength(0);
  });
});

describe('validarFiltrosDaFrase', () => {
  it('descarta CNAE inválido, UF inválida e situação desconhecida', () => {
    const filtros = validarFiltrosDaFrase({
      cnaes: [
        { codigo: '1091102', descricao: 'Panificação' },
        { codigo: '123', descricao: 'Curto demais' },
        { codigo: '1091102', descricao: 'Duplicado' },
      ],
      cidades: [
        { nome: 'Campinas', uf: 'sp' },
        { nome: 'Lugar Nenhum', uf: 'XX' },
      ],
      situacoes: ['ativa', 'bogus'],
    });
    expect(filtros.cnaes).toEqual([
      { codigo: '1091101', descricao: 'Fabricação de produtos de panificação industrial' },
    ]);
    expect(filtros.cidades).toEqual([{ nome: 'Campinas', uf: 'SP' }]);
    expect(filtros.situacoes).toEqual(['ativa']);
  });

  it('sem situação declarada, usa só ativa', () => {
    const filtros = validarFiltrosDaFrase({
      cnaes: [{ codigo: '5611201', descricao: 'Restaurantes e similares' }],
    });
    expect(filtros.situacoes).toEqual(['ativa']);
    expect(filtros.cidades).toEqual([]);
  });
});
