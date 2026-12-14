import { describe, expect, it } from 'vitest';
import { analisarCsv } from '../listas/csv.js';
import {
  gravarEmpresas,
  linhaDoCsvParaSalvar,
  linhasDeEmpresasParaGravar,
  type ClienteUpsertEmpresas,
  type LinhaEmpresaParaSalvar,
} from './linhas.js';

type Registro = Record<string, unknown>;

/**
 * Tabela `empresas` falsa com a semântica do upsert do supabase-js/PostgREST:
 * as colunas enviadas são a união das chaves do lote, chave ausente numa
 * linha vira null, e o conflito em conta_id+cnpj atualiza só essas colunas.
 * Uma linha nova recebe o default da coluna (eh_mei: null).
 */
function tabelaEmpresasFalsa() {
  const linhas = new Map<string, Registro>();
  const chamadas: string[][] = [];
  const cliente: ClienteUpsertEmpresas = {
    from: () => ({
      upsert: (lote, opcoes) => ({
        select: async () => {
          expect(opcoes.onConflict).toBe('conta_id,cnpj');
          const registros = lote as Registro[];
          const colunas = [...new Set(registros.flatMap((registro) => Object.keys(registro)))];
          chamadas.push(colunas);
          const data = registros.map((registro) => {
            const chave = `${String(registro.conta_id)}:${String(registro.cnpj)}`;
            const existente = linhas.get(chave) ?? { id: `id-${chave}`, eh_mei: null };
            for (const coluna of colunas) existente[coluna] = registro[coluna] ?? null;
            linhas.set(chave, existente);
            return { id: existente.id };
          });
          return { data, error: null };
        },
      }),
    }),
  };
  const ehMei = (cnpj: string) => linhas.get(`conta-1:${cnpj}`)?.eh_mei;
  return { cliente, ehMei, chamadas };
}

const AGORA = new Date('2026-12-14T12:00:00Z');
const CNPJ_A = '11222333000181';
const CNPJ_B = '11444777000161';

function empresaDaBusca(cnpj: string, ehMei: boolean | null): LinhaEmpresaParaSalvar {
  return {
    cnpj,
    razaoSocial: `Empresa ${cnpj}`,
    atividadeCodigo: '9602501',
    atividadeDescricao: 'Cabeleireiros',
    cidade: 'São Paulo',
    uf: 'SP',
    situacaoCodigo: '2',
    situacao: 'ativa',
    celular: '+5511987654321',
    ehMei,
  };
}

function csv(...linhas: string[]) {
  const analise = analisarCsv(['cnpj,razao_social,celular,mei', ...linhas].join('\n'));
  expect(analise.recusadas).toEqual([]);
  return analise.aceitas.map(linhaDoCsvParaSalvar);
}

async function gravar(cliente: ClienteUpsertEmpresas, empresas: LinhaEmpresaParaSalvar[]) {
  return gravarEmpresas(cliente, linhasDeEmpresasParaGravar('conta-1', empresas, AGORA));
}

describe('gravarEmpresas preserva o MEI já conhecido', () => {
  it('reimportar o CSV sem sinal de MEI mantém eh_mei = true', async () => {
    const { cliente, ehMei } = tabelaEmpresasFalsa();
    await gravar(cliente, csv(`${CNPJ_A},Empresa A,11987654321,sim`));
    expect(ehMei(CNPJ_A)).toBe(true);

    await gravar(cliente, csv(`${CNPJ_A},Empresa A,11987654321,`));
    expect(ehMei(CNPJ_A)).toBe(true);
  });

  it('a Busca sem sinal depois de um CSV com mei=sim mantém eh_mei = true', async () => {
    const { cliente, ehMei } = tabelaEmpresasFalsa();
    await gravar(cliente, csv(`${CNPJ_A},Empresa A,11987654321,sim`));

    await gravar(cliente, [empresaDaBusca(CNPJ_A, null)]);
    expect(ehMei(CNPJ_A)).toBe(true);
  });

  it('CSV com mei=nao sobrescreve um MEI conhecido: é sinal da pessoa', async () => {
    const { cliente, ehMei } = tabelaEmpresasFalsa();
    await gravar(cliente, [empresaDaBusca(CNPJ_A, true)]);

    await gravar(cliente, csv(`${CNPJ_A},Empresa A,11987654321,nao`));
    expect(ehMei(CNPJ_A)).toBe(false);
  });

  it('lote misto grava cada linha com o próprio valor e devolve todos os ids', async () => {
    const { cliente, ehMei } = tabelaEmpresasFalsa();
    await gravar(cliente, [empresaDaBusca(CNPJ_A, true), empresaDaBusca(CNPJ_B, true)]);

    const ids = await gravar(cliente, [
      empresaDaBusca(CNPJ_A, false),
      empresaDaBusca(CNPJ_B, null),
    ]);

    expect(ehMei(CNPJ_A)).toBe(false);
    expect(ehMei(CNPJ_B)).toBe(true);
    expect(ids.sort()).toEqual([`id-conta-1:${CNPJ_A}`, `id-conta-1:${CNPJ_B}`]);
  });

  it('empresa nova sem sinal fica como MEI não checado', async () => {
    const { cliente, ehMei, chamadas } = tabelaEmpresasFalsa();
    await gravar(cliente, [empresaDaBusca(CNPJ_A, null)]);

    expect(ehMei(CNPJ_A)).toBeNull();
    expect(chamadas).toHaveLength(1);
  });
});
