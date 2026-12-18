export interface TextoDosFiltros {
  cnaesTexto: string;
  cidadesTexto: string;
  ufsTexto: string;
  situacoes: string[];
}

export interface FiltrosParaBusca {
  cnaes: string[];
  cidades: string[];
  ufs: string[];
}

function ehRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : '';
}

function registros(valor: unknown): Record<string, unknown>[] {
  return Array.isArray(valor) ? valor.filter(ehRegistro) : [];
}

function linhas(conteudo: string): string[] {
  return conteudo
    .split('\n')
    .map((linha) => linha.trim())
    .filter((linha) => linha.length > 0);
}

/**
 * Converte `filtros` da resposta de POST /api/empresas/frase
 * (`cnaes: {codigo, descricao}[]`, `cidades: {nome, uf}[]`) no texto
 * editável dos campos da Busca de empresas.
 */
export function filtrosDaFraseParaTexto(filtros: unknown): TextoDosFiltros {
  const bruto = ehRegistro(filtros) ? filtros : {};
  const cnaesTexto = registros(bruto.cnaes)
    .map((cnae) => ({ codigo: texto(cnae.codigo), descricao: texto(cnae.descricao) }))
    .filter((cnae) => cnae.codigo.length > 0)
    .map((cnae) => (cnae.descricao ? `${cnae.codigo} - ${cnae.descricao}` : cnae.codigo))
    .join('\n');
  const cidades = registros(bruto.cidades)
    .map((cidade) => ({ nome: texto(cidade.nome), uf: texto(cidade.uf).toUpperCase() }))
    .filter((cidade) => cidade.nome.length > 0);
  const cidadesTexto = cidades
    .map((cidade) => (cidade.uf ? `${cidade.nome};${cidade.uf}` : cidade.nome))
    .join('\n');
  const ufsTexto = [
    ...new Set(cidades.map((cidade) => cidade.uf).filter((uf) => uf.length === 2)),
  ].join(', ');
  const situacoes = Array.isArray(bruto.situacoes)
    ? bruto.situacoes.filter((item): item is string => typeof item === 'string')
    : [];
  return { cnaesTexto, cidadesTexto, ufsTexto, situacoes };
}

/** Lê os campos editáveis da Busca de empresas no formato de POST /api/empresas/buscar. */
export function textoParaFiltrosDeBusca(
  campos: Pick<TextoDosFiltros, 'cnaesTexto' | 'cidadesTexto' | 'ufsTexto'>,
): FiltrosParaBusca {
  const cnaes = linhas(campos.cnaesTexto)
    .map((linha) =>
      linha
        .replace(/\s-\s.*$/, '')
        .replace(/\D/g, '')
        .slice(0, 7),
    )
    .filter((codigo) => codigo.length === 7);
  const cidades = linhas(campos.cidadesTexto)
    .map((linha) => linha.split(';')[0]?.trim() ?? '')
    .filter((cidade) => cidade.length > 0);
  const ufs = campos.ufsTexto
    .split(/[,\s]+/)
    .map((uf) => uf.trim().toUpperCase())
    .filter((uf) => uf.length === 2);
  return { cnaes, cidades, ufs };
}
