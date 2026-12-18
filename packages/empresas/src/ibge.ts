/**
 * Converte nomes de cidades em códigos IBGE de município. A API do CNPJá
 * só filtra o município pelo código; a busca livre (`search`) casa texto
 * em qualquer campo e traz outras cidades.
 * API de localidades do IBGE: https://servicodados.ibge.gov.br/api/docs/localidades
 */

import type { FuncaoFetch } from './cnpja.js';
import { ErroCnpja } from './erros.js';

const BASE_LOCALIDADES = 'https://servicodados.ibge.gov.br/api/v1/localidades';

function chaveDoNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export async function codigosIbgeDasCidades(
  cidades: readonly string[],
  ufs: readonly string[],
  buscar: FuncaoFetch,
): Promise<string[]> {
  const url =
    ufs.length > 0
      ? `${BASE_LOCALIDADES}/estados/${ufs.join('|')}/municipios?view=nivelado`
      : `${BASE_LOCALIDADES}/municipios?view=nivelado`;
  let municipios: unknown;
  try {
    const resposta = await buscar(url);
    if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
    municipios = await resposta.json();
  } catch (erro) {
    throw new ErroCnpja(
      `Não foi possível consultar as cidades no IBGE: ${erro instanceof Error ? erro.message : String(erro)}.`,
    );
  }
  if (!Array.isArray(municipios)) {
    throw new ErroCnpja('O IBGE não devolveu a lista de municípios esperada.');
  }

  const codigosPorNome = new Map<string, string[]>();
  for (const municipio of municipios as Record<string, unknown>[]) {
    const nome = municipio['municipio-nome'];
    const codigo = municipio['municipio-id'];
    if (typeof nome !== 'string' || codigo === undefined) continue;
    const chave = chaveDoNome(nome);
    codigosPorNome.set(chave, [...(codigosPorNome.get(chave) ?? []), String(codigo)]);
  }

  const codigos: string[] = [];
  const naoEncontradas: string[] = [];
  for (const cidade of cidades) {
    const encontrados = codigosPorNome.get(chaveDoNome(cidade));
    if (encontrados === undefined) naoEncontradas.push(cidade);
    else codigos.push(...encontrados.filter((codigo) => !codigos.includes(codigo)));
  }
  if (naoEncontradas.length > 0) {
    throw new ErroCnpja(
      `Cidade não encontrada no IBGE${ufs.length > 0 ? ` (${ufs.join(', ')})` : ''}: ${naoEncontradas.join(', ')}. Confira o nome e a UF.`,
    );
  }
  return codigos;
}
