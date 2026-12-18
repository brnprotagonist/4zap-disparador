import { describe, expect, it } from 'vitest';
import modeloCriado from './fixtures/modelo-criado.json' with { type: 'json' };
import modelosLista from './fixtures/modelos-lista.json' with { type: 'json' };
import numeroDetalhes from './fixtures/numero-detalhes.json' with { type: 'json' };
import usoMes from './fixtures/uso-mes.json' with { type: 'json' };
import { corpoDaChamada, criarCanal, criarFetchEspiao } from './helpers.js';

describe('criarModelo', () => {
  it('cria o Modelo com cabeçalho de imagem, corpo e exemplos', async () => {
    const { buscar, chamadas } = criarFetchEspiao(modeloCriado);
    const canal = criarCanal('producao', buscar);

    const resultado = await canal.criarModelo({
      nome: 'oferta_embalagens',
      categoria: 'marketing',
      idioma: 'pt_BR',
      corpo: 'Olá {{1}}, segue a oferta de {{2}}.',
      imagemExemplo: '4::aW1hZ2UvanBlZw==:ARa1ZDhwbLZM3EENeeg',
      exemplosVariaveis: ['Empresa Exemplo', 'caixas'],
    });

    expect(resultado).toEqual({ id: '1627019861106475', status: 'pendente' });
    expect(chamadas[0]?.[0]).toContain('/123456789012345/message_templates');
    const corpo = corpoDaChamada(chamadas, 0);
    expect(corpo.name).toBe('oferta_embalagens');
    expect(corpo.category).toBe('MARKETING');
    expect(corpo.language).toBe('pt_BR');
    expect(corpo.parameter_format).toBe('POSITIONAL');
    expect(corpo.components).toEqual([
      {
        type: 'HEADER',
        format: 'IMAGE',
        example: { header_handle: ['4::aW1hZ2UvanBlZw==:ARa1ZDhwbLZM3EENeeg'] },
      },
      {
        type: 'BODY',
        text: 'Olá {{1}}, segue a oferta de {{2}}.',
        example: { body_text: [['Empresa Exemplo', 'caixas']] },
      },
    ]);
  });
});

describe('lerModelo', () => {
  it('lê status e categoria aprovada sem vazar tipos do provedor', async () => {
    const { buscar, chamadas } = criarFetchEspiao(modelosLista);
    const canal = criarCanal('producao', buscar);

    const info = await canal.lerModelo('oferta_embalagens');

    expect(info).toEqual({
      id: '1192339204654487',
      nome: 'oferta_embalagens',
      idioma: 'pt_BR',
      status: 'aprovado',
      categoria: 'marketing',
      qualidade: 'desconhecida',
    });
    expect(String(chamadas[0]?.[0])).toContain('name=oferta_embalagens');
  });

  it('falha quando o Modelo não existe na conta', async () => {
    const { buscar } = criarFetchEspiao({ data: [] });
    const canal = criarCanal('producao', buscar);

    await expect(canal.lerModelo('nao_existe')).rejects.toThrow(/não encontrado/);
  });
});

describe('lerQualidadeNumero', () => {
  it('traduz GREEN/TIER_250 para verde e limite de 250 empresas em 24h', async () => {
    const { buscar } = criarFetchEspiao(numeroDetalhes);
    const canal = criarCanal('producao', buscar);

    await expect(canal.lerQualidadeNumero()).resolves.toEqual({
      qualidade: 'verde',
      limiteTier: 'TIER_250',
      limiteEmpresas24h: 250,
    });
  });
});

describe('lerUsoMes', () => {
  it('lê o uso faturável e o custo do período na Platform API', async () => {
    const { buscar, chamadas } = criarFetchEspiao(usoMes);
    const canal = criarCanal('producao', buscar);

    const uso = await canal.lerUsoMes({
      inicio: '2026-12-01T00:00:00Z',
      fim: '2026-12-31T00:00:00Z',
    });

    expect(uso).toEqual({
      inicio: '2026-12-01T00:00:00Z',
      fim: '2026-12-31T00:00:00Z',
      moeda: 'USD',
      mensagensFaturaveis: 1234,
      custoMicroUnidade: 115000,
    });
    expect(String(chamadas[0]?.[0])).toContain('/whatsapp/accounts/123456789012345/usage');
    expect(String(chamadas[0]?.[0])).toContain('start_time=2026-12-01T00%3A00%3A00Z');
  });
});
