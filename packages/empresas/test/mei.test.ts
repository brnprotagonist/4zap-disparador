import { describe, expect, it } from 'vitest';
import { ClienteCnpja, meiDoRegistroCnpja } from '../src/index.js';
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
  it('identifica MEI pelo SIMEI, depois pela natureza 213-5, e marca null sem sinal', async () => {
    const resultado = await criarCliente([buscaMei]).pesquisar({ cnaes: ['9602501'] });

    expect(resultado.empresas.map((empresa) => [empresa.razaoSocial, empresa.ehMei])).toEqual([
      ['MARIA SILVA CABELEIREIRA', true],
      ['JOAO SOUZA SALAO', true],
      ['ANA COSTA BELEZA', false],
      ['SALAO EXEMPLO LTDA', false],
      ['ESPACO BELEZA SEM SINAL', null],
    ]);
  });

  it('registros sem natureza nem SIMEI ficam com MEI não checado', async () => {
    const resultado = await criarCliente([pagina1]).pesquisar({ cnaes: ['6311900'], limite: 2 });

    expect(resultado.empresas.map((empresa) => empresa.ehMei)).toEqual([null, null]);
  });

  it('aceita a natureza como número, texto com hífen ou code', () => {
    expect(meiDoRegistroCnpja({ nature: { id: '213-5' } })).toBe(true);
    expect(meiDoRegistroCnpja({ nature: { code: 2135 } })).toBe(true);
    expect(meiDoRegistroCnpja({ nature: { id: 2062 } })).toBe(false);
    expect(meiDoRegistroCnpja({ nature: { id: 'x' } })).toBeNull();
    expect(meiDoRegistroCnpja({ simei: { optant: 'sim' } })).toBeNull();
    expect(meiDoRegistroCnpja(undefined)).toBeNull();
  });
});
