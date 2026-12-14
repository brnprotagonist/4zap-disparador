import { describe, expect, it } from 'vitest';
import {
  ClienteCnpja,
  ErroCotaCnpjaEsgotada,
  configuracaoCnpjaDeAmbiente,
  type FuncaoFetch,
} from '../src/index.js';
import pagina1 from './fixtures/busca-pagina-1.json' with { type: 'json' };
import pagina2 from './fixtures/busca-pagina-2.json' with { type: 'json' };
import { criarFetchEspiao, criarFetchSequencial, criarRelogioFalso } from './helpers.js';

function criarCliente(buscar: FuncaoFetch) {
  const relogio = criarRelogioFalso();
  const cliente = new ClienteCnpja({
    chaveApi: 'chave-de-teste',
    buscar,
    agora: relogio.agora,
    dormir: relogio.dormir,
  });
  return { cliente, relogio };
}

describe('ClienteCnpja.pesquisar', () => {
  it('busca por CNAE, UF e situação, pagina por cursor e deduplica pelo CNPJ', async () => {
    const { buscar, chamadas } = criarFetchSequencial([pagina1, pagina2]);
    const { cliente } = criarCliente(buscar);

    const resultado = await cliente.pesquisar({
      cnaes: ['6311900', '1091102'],
      ufs: ['sp'],
      situacoes: ['ativa', 'suspensa'],
      limite: 10,
    });

    expect(resultado.total).toBe(3);
    expect(resultado.empresas.map((e) => e.cnpj)).toEqual([
      '37335118000180',
      '11222333000181',
      '99888777000155',
    ]);
    expect(resultado.consultasCacheEstimadas).toBe(4);

    const primeiraUrl = String(chamadas[0]?.[0]);
    expect(primeiraUrl).toContain('economicActivities.code.some=6311900%2C1091102');
    expect(primeiraUrl).toContain('status.code.in=ACTIVE%2CSUSPENDED');
    expect(primeiraUrl).toContain('address.state.in=SP');
    const segundaUrl = String(chamadas[1]?.[0]);
    expect(segundaUrl).toContain('cursor=9ed11ce29dc14f9c78304c1a403e9f85');
    expect(segundaUrl).not.toContain('economicActivities');

    const init = chamadas[0]?.[1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe('chave-de-teste');
  });

  it('mostra razão social, atividade, cidade, situação e celular E.164', async () => {
    const { buscar } = criarFetchSequencial([pagina1, pagina2]);
    const { cliente } = criarCliente(buscar);

    const resultado = await cliente.pesquisar({ cnaes: ['6311900'] });

    expect(resultado.empresas[0]).toMatchObject({
      razaoSocial: 'CNPJA TECNOLOGIA LTDA',
      atividadeCodigo: '6311900',
      cidade: 'São Paulo',
      uf: 'SP',
      situacaoCodigo: 'ACTIVE',
      situacao: 'ativa',
      celular: '+5511971564144',
    });
    // Só telefone fixo: sem celular.
    expect(resultado.empresas[1]?.celular).toBeUndefined();
    // Telefone nacional vira E.164 +55.
    expect(resultado.empresas[2]?.celular).toBe('+5511987654321');
    expect(resultado.empresas[2]?.situacao).toBe('suspensa');
  });

  it('cidade por nome vira busca livre; código IBGE filtra direto', async () => {
    const { buscar, chamadas } = criarFetchEspiao({ total: 0, nextCursor: null, records: [] });
    const { cliente } = criarCliente(buscar);

    await cliente.pesquisar({ cidades: ['São Paulo'], limite: 5 });
    expect(String(chamadas[0]?.[0])).toContain('search=S%C3%A3o+Paulo');

    await cliente.pesquisar({ codigosMunicipioIbge: ['3550308'], cidades: ['Ignorada'] });
    const segunda = String(chamadas[1]?.[0]);
    expect(segunda).toContain('address.municipality.in=3550308');
    expect(segunda).not.toContain('search=');
  });

  it('somenteCelular pede MOBILE ao CNPJá e descarta quem não tem celular', async () => {
    const { buscar, chamadas } = criarFetchSequencial([pagina1, pagina2]);
    const { cliente } = criarCliente(buscar);

    const resultado = await cliente.pesquisar({ somenteCelular: true });

    expect(String(chamadas[0]?.[0])).toContain('phones.type.code.some=MOBILE');
    expect(resultado.empresas.map((e) => e.cnpj)).toEqual(['37335118000180', '99888777000155']);
  });

  it('respeita o ritmo de 5 requisições por segundo entre páginas', async () => {
    const { buscar } = criarFetchSequencial([pagina1, pagina2]);
    const { cliente, relogio } = criarCliente(buscar);

    await cliente.pesquisar({ limite: 10 });

    expect(relogio.dormidas.length).toBeGreaterThanOrEqual(1);
    expect(relogio.dormidas.every((ms) => ms >= 200)).toBe(true);
    expect(cliente.lerUso().requisicoes).toBe(2);
    expect(cliente.lerUso().limiteRequisicoesPorSegundo).toBe(5);
    expect(cliente.lerUso().cotaCacheMensalPlanoFree).toBe(1000);
  });

  it('cota esgotada (402) vira ErroCotaCnpjaEsgotada', async () => {
    const { buscar } = criarFetchEspiao(
      { code: 'CACHED_QUERY_QUOTA_EXCEEDED', message: 'Cota esgotada' },
      402,
    );
    const { cliente } = criarCliente(buscar);

    await expect(cliente.pesquisar({ cnaes: ['6311900'] })).rejects.toBeInstanceOf(
      ErroCotaCnpjaEsgotada,
    );
  });

  it('sem chave na configuração, falha antes de chamar a rede', () => {
    expect(() => new ClienteCnpja(configuracaoCnpjaDeAmbiente({}))).toThrow(/CNPJA_API_KEY/);
  });
});
