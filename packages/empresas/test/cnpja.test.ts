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
    expect(primeiraUrl).toContain('primaryActivity.code.in=6311900%2C1091102');
    expect(primeiraUrl).toContain('status.code.in=ACTIVE%2CSUSPENDED');
    expect(primeiraUrl).toContain('address.state.in=SP');
    const segundaUrl = String(chamadas[1]?.[0]);
    expect(segundaUrl).toContain('cursor=9ed11ce29dc14f9c78304c1a403e9f85');
    expect(segundaUrl).not.toContain('primaryActivity');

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

  it('cidade por nome vira código IBGE das UFs pedidas e filtra o município', async () => {
    const municipiosIbge = [
      { 'municipio-id': 3548500, 'municipio-nome': 'Santos', 'UF-sigla': 'SP' },
      { 'municipio-id': 3548005, 'municipio-nome': 'Santo Anastácio', 'UF-sigla': 'SP' },
      { 'municipio-id': 3550308, 'municipio-nome': 'São Paulo', 'UF-sigla': 'SP' },
    ];
    const vazia = { total: 0, nextCursor: null, records: [] };
    const { buscar, chamadas } = criarFetchSequencial([municipiosIbge, vazia]);
    const { cliente } = criarCliente(buscar);

    await cliente.pesquisar({ cidades: ['santos', 'SAO PAULO'], ufs: ['sp'], limite: 5 });

    expect(String(chamadas[0]?.[0])).toBe(
      'https://servicodados.ibge.gov.br/api/v1/localidades/estados/SP/municipios?view=nivelado',
    );
    const busca = String(chamadas[1]?.[0]);
    expect(busca).toContain('address.municipality.in=3548500%2C3550308');
    expect(busca).not.toContain('search=');
    expect(chamadas).toHaveLength(2);
  });

  it('cidade que o IBGE não conhece falha antes de consultar o CNPJá', async () => {
    const { buscar, chamadas } = criarFetchSequencial([
      [{ 'municipio-id': 3548500, 'municipio-nome': 'Santos', 'UF-sigla': 'SP' }],
    ]);
    const { cliente } = criarCliente(buscar);

    await expect(cliente.pesquisar({ cidades: ['Santos', 'Gotham'], ufs: ['SP'] })).rejects.toThrow(
      'Gotham',
    );
    expect(chamadas).toHaveLength(1);
  });

  it('código IBGE informado filtra direto, sem consultar o IBGE', async () => {
    const { buscar, chamadas } = criarFetchEspiao({ total: 0, nextCursor: null, records: [] });
    const { cliente } = criarCliente(buscar);

    await cliente.pesquisar({ codigosMunicipioIbge: ['3550308'], cidades: ['Ignorada'] });

    expect(chamadas).toHaveLength(1);
    expect(String(chamadas[0]?.[0])).toContain('address.municipality.in=3550308');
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
