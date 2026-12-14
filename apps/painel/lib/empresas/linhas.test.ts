import { ClienteCnpja, type FuncaoFetch } from '@4zap/empresas';
import { describe, expect, it } from 'vitest';
import buscaMei from '../../../../packages/empresas/test/fixtures/busca-mei.json' with { type: 'json' };
import { aplicarListaLimpa } from '../listas/lista-limpa.js';
import { linhasDeEmpresasParaGravar, validarEmpresasParaSalvar } from './linhas.js';

const buscar: FuncaoFetch = async () =>
  new Response(JSON.stringify(buscaMei), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

async function empresasDoFormulario() {
  const cliente = new ClienteCnpja({ chaveApi: 'chave-de-teste', buscar, intervaloMinimoMs: 0 });
  const { empresas } = await cliente.pesquisar({ cnaes: ['9602501'] });
  return validarEmpresasParaSalvar(JSON.parse(JSON.stringify(empresas)) as unknown);
}

describe('MEI da busca do CNPJá até a lista limpa', () => {
  it('grava eh_mei vindo do CNPJá, com null para MEI não checado', async () => {
    const validas = await empresasDoFormulario();
    const linhas = linhasDeEmpresasParaGravar('conta-1', validas, new Date('2026-12-14T12:00:00Z'));

    expect(linhas.map((linha) => [linha.cnpj, linha.eh_mei])).toEqual([
      ['41222333000101', true],
      ['41222333000282', true],
      ['41222333000363', false],
      ['41222333000444', false],
      ['41222333000525', null],
    ]);
    expect(linhas.every((linha) => linha.conta_id === 'conta-1')).toBe(true);
  });

  it('a lista limpa remove os MEIs e conta quem não pôde ser checado', async () => {
    const validas = await empresasDoFormulario();
    const resultado = aplicarListaLimpa(validas, {
      telefonesRecentes90Dias: new Set(),
      naoAceitouContato: new Set(),
    });

    expect(resultado.removidasPorRegra.mei).toBe(2);
    expect(resultado.limpas.map((empresa) => empresa.cnpj)).toEqual([
      '41222333000363',
      '41222333000444',
      '41222333000525',
    ]);
    expect(resultado.meiNaoChecado).toBe(1);
  });

  it('valor de MEI que não é booleano chega como não checado', () => {
    const [empresa] = validarEmpresasParaSalvar([
      { cnpj: '41222333000101', razaoSocial: 'X', ehMei: 'sim' },
    ]);
    expect(empresa?.ehMei).toBeNull();
  });
});
