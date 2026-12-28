import { filtrosDaFraseParaTexto, type TextoDosFiltros } from './filtros-formulario';

export interface EmpresaResultado {
  cnpj: string;
  razaoSocial: string;
  atividadeCodigo: string;
  atividadeDescricao: string;
  cidade: string;
  uf: string;
  situacaoCodigo: string;
  situacao: string;
  celular?: string;
  ehMei: boolean | null;
}

export interface UsoCnpjaUi {
  requisicoes: number;
  consultasCacheEstimadas: number;
  limiteRequisicoesPorSegundo: number;
  cotaCacheMensalPlanoFree: number;
  cotaTempoRealMensalPlanoFree: number;
  saldoOficial: string;
}

export interface ListaSalva {
  id: string;
  nome: string;
  quantidade: number;
}

export interface ResultadoBuscaUi {
  empresas: EmpresaResultado[];
  total: number;
  nextCursor?: string;
  uso?: UsoCnpjaUi;
}

export interface FraseConvertidaUi {
  campos: TextoDosFiltros;
  custoIa?: number;
}

export const ROTULOS_SITUACAO: Record<string, string> = {
  ativa: 'Ativa',
  suspensa: 'Suspensa',
  inapta: 'Inapta',
  baixada: 'Baixada',
  nula: 'Nula',
  desconhecida: 'Desconhecida',
};

export const SITUACOES_DISPONIVEIS = Object.keys(ROTULOS_SITUACAO).filter(
  (situacao) => situacao !== 'desconhecida',
);

function ehRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function numero(valor: unknown): number {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : 0;
}

/** Lê o objeto `uso` devolvido por /api/empresas/uso e /api/empresas/buscar. */
export function lerUsoCnpja(uso: unknown): UsoCnpjaUi | undefined {
  if (!ehRegistro(uso)) return undefined;
  return {
    requisicoes: numero(uso.requisicoes),
    consultasCacheEstimadas: numero(uso.consultasCacheEstimadas),
    limiteRequisicoesPorSegundo: numero(uso.limiteRequisicoesPorSegundo),
    cotaCacheMensalPlanoFree: numero(uso.cotaCacheMensalPlanoFree),
    cotaTempoRealMensalPlanoFree: numero(uso.cotaTempoRealMensalPlanoFree),
    saldoOficial: typeof uso.saldoOficial === 'string' ? uso.saldoOficial : '',
  };
}

/** Lê a resposta de POST /api/empresas/frase sem confundir com os campos achatados. */
export function lerFiltrosDaFrase(dados: unknown): FraseConvertidaUi {
  const bruto = ehRegistro(dados) ? dados : {};
  const campos = filtrosDaFraseParaTexto(bruto.filtros);
  const custoIa =
    typeof bruto.custoEstimadoUsd === 'number' && Number.isFinite(bruto.custoEstimadoUsd)
      ? bruto.custoEstimadoUsd
      : undefined;
  return custoIa === undefined ? { campos } : { campos, custoIa };
}

/** Lê a resposta de POST /api/empresas/buscar; total ausente cai no tamanho da lista. */
export function lerResultadoBusca(dados: unknown): ResultadoBuscaUi {
  const bruto = ehRegistro(dados) ? dados : {};
  const empresas = Array.isArray(bruto.empresas)
    ? (bruto.empresas.filter(ehRegistro) as unknown as EmpresaResultado[])
    : [];
  const total = typeof bruto.total === 'number' ? bruto.total : empresas.length;
  const nextCursor =
    typeof bruto.nextCursor === 'string' && bruto.nextCursor.length > 0
      ? bruto.nextCursor
      : undefined;
  const uso = lerUsoCnpja(bruto.uso);
  return {
    empresas,
    total,
    ...(nextCursor !== undefined ? { nextCursor } : {}),
    ...(uso !== undefined ? { uso } : {}),
  };
}

/** Junta a página nova ao fim da lista, sem repetir CNPJ. */
export function acumularEmpresas(
  atuais: ReadonlyArray<EmpresaResultado>,
  novas: ReadonlyArray<EmpresaResultado>,
): EmpresaResultado[] {
  const vistas = new Set(atuais.map((empresa) => empresa.cnpj));
  const resultado = [...atuais];
  for (const empresa of novas) {
    if (vistas.has(empresa.cnpj)) continue;
    vistas.add(empresa.cnpj);
    resultado.push(empresa);
  }
  return resultado;
}

/**
 * Lê a Lista salva por POST /api/empresas/salvar. A rota devolve `id` e mantém
 * `listaId`; o fallback aceita respostas antigas que só tinham `listaId`.
 */
export function lerListaSalva(
  dados: unknown,
  nomeEnviado: string,
  quantidadeEnviada: number,
): ListaSalva {
  const bruto = ehRegistro(dados) ? dados : {};
  const id =
    typeof bruto.id === 'string' && bruto.id.length > 0
      ? bruto.id
      : typeof bruto.listaId === 'string' && bruto.listaId.length > 0
        ? bruto.listaId
        : '';
  if (id.length === 0) {
    throw new Error('A resposta de salvar não trouxe o id da lista.');
  }
  const nome = typeof bruto.nome === 'string' && bruto.nome.length > 0 ? bruto.nome : nomeEnviado;
  const quantidade = typeof bruto.quantidade === 'number' ? bruto.quantidade : quantidadeEnviada;
  return { id, nome, quantidade };
}

export function formatarQuantidadeEmpresas(quantidade: number): string {
  return `${quantidade} ${quantidade === 1 ? 'empresa' : 'empresas'}`;
}

export function formatarCustoIa(custo: number): string {
  return `Custo estimado desta conversão: US$ ${custo.toFixed(6)}`;
}

export function formatarUsoCnpja(uso: UsoCnpjaUi | undefined): string {
  if (!uso) return 'Carregando o uso…';
  const buscas =
    uso.requisicoes === 1 ? 'Busca nesta sessão: 1.' : `Buscas nesta sessão: ${uso.requisicoes}.`;
  return `${buscas} O plano grátis traz até 1.000 empresas por mês.`;
}

/** Frase da busca como rótulo do resumo; sem frase, resume os filtros editados. */
export function resumoDoFiltro(
  frase: string,
  campos: Pick<TextoDosFiltros, 'cnaesTexto' | 'cidadesTexto'>,
): string {
  const texto = frase.trim();
  if (texto.length > 0) return texto;
  const cidades = campos.cidadesTexto
    .split('\n')
    .map((linha) => linha.trim())
    .filter((linha) => linha.length > 0);
  const cnaes = campos.cnaesTexto
    .split('\n')
    .map((linha) => linha.trim())
    .filter((linha) => linha.length > 0);
  const itens = [...cidades, ...cnaes];
  if (itens.length === 0) return 'Filtros selecionados';
  const primeiro = itens[0] ?? '';
  return itens.length > 1 ? `${primeiro} (+${itens.length - 1})` : primeiro;
}
