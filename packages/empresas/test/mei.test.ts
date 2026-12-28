import { describe, expect, it } from 'vitest';
import { ClienteCnpja, meiDoRegistroCnpja, nomeIndicaMei } from '../src/index.js';
import buscaMei from './fixtures/busca-mei.json' with { type: 'json' };
import pagina1 from './fixtures/busca-pagina-1.json' with { type: 'json' };
import { criarFetchSequencial, criarRelogioFalso } from './helpers.js';

function criarCliente(corpos: unknown[]) {
  const relogio = criarRelogioFalso();
  const { buscar } = criarFetchSequencial(corpos);
  return new ClienteCnpja({
    chaveApi: 'chave-de-teste',
    buscar,
    agora: relogio.agora,
    dormir: relogio.dormir,
  });
}

describe('MEI na busca do CNPJá', () => {
  it('identifica MEI pelo regime, depois pela natureza 213-5, e marca null sem sinal', async () => {
    const resultado = await criarCliente([buscaMei]).pesquisar({ cnaes: ['9602501'] });

    expect(resultado.empresas.map((empresa) => [empresa.razaoSocial, empresa.ehMei])).toEqual([
      ['MARIA SILVA CABELEIREIRA', true],
      ['JOAO SOUZA SALAO', true],
      ['ANA COSTA BELEZA', false],
      ['SALAO EXEMPLO LTDA', false],
      ['ESPACO BELEZA SEM SINAL', null],
    ]);
  });

  it('registros sem natureza nem regime ficam com MEI não checado', async () => {
    const resultado = await criarCliente([pagina1]).pesquisar({ cnaes: ['6311900'], limite: 2 });

    expect(resultado.empresas.map((empresa) => empresa.ehMei)).toEqual([null, null]);
  });

  it('o regime vence a natureza, e sinal desconhecido fica null', () => {
    const individual = { legalNature: { code: '2135' } };
    expect(meiDoRegistroCnpja(individual)).toBe(true);
    expect(
      meiDoRegistroCnpja({ ...individual, taxRegime: { type: { code: 'SIMPLES_NACIONAL' } } }),
    ).toBe(false);
    expect(meiDoRegistroCnpja({ legalNature: { code: '2062' } })).toBe(false);
    expect(meiDoRegistroCnpja({ taxRegime: { type: null } })).toBeNull();
    expect(meiDoRegistroCnpja(undefined)).toBeNull();
  });

  it('a pesquisa pede ao CNPJá só regimes que não são MEI', async () => {
    const relogio = criarRelogioFalso();
    const { buscar, chamadas } = criarFetchSequencial([pagina1]);
    const cliente = new ClienteCnpja({ chaveApi: 'x', buscar, ...relogio });
    await cliente.pesquisar({ cnaes: ['4721102'], limite: 2 });
    const url = new URL(String(chamadas[0]?.[0]));
    const regimes = url.searchParams.get('company.taxRegime.type.code.in')?.split(',');
    expect(regimes).toContain('SIMPLES_NACIONAL');
    expect(regimes).not.toContain('SIMPLES_NACIONAL_SIMEI');
  });

  it('reconhece o nome de MEI só quando traz a raiz do próprio CNPJ', () => {
    expect(nomeIndicaMei('65.232.287 FULANO DE TAL', '65232287000120')).toBe(true);
    expect(nomeIndicaMei('65.232.287 FULANO DE TAL', '11222333000181')).toBe(false);
    expect(nomeIndicaMei('PADARIA 24 HORAS LTDA', '65232287000120')).toBe(false);
  });
});
