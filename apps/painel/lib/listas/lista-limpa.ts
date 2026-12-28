import { nomeIndicaMei, normalizarTelefoneBrasil } from '@4zap/empresas';

/**
 * Lista limpa (CONTEXT.md): resultado depois dos filtros de proteção.
 * Funções puras: quem aplicou a regra fica de fora, e o painel mostra
 * quantos saíram por cada regra. Cada empresa removida é contada uma
 * única vez, na primeira regra que falha, nesta ordem:
 * sem celular → inativa → MEI → telefone em vários CNPJs →
 * recebeu nos últimos 90 dias → não aceitou contato.
 */

export interface EmpresaParaListaLimpa {
  /** Id da Empresa na Conta; usado para reconhecer impedimentos por Envio. */
  id?: string;
  cnpj: string;
  razaoSocial: string;
  /** Celular em E.164 quando houver; outro valor é tratado como sem celular. */
  celular?: string | null;
  /** Código do CNPJá, ex.: ACTIVE. Vazio é tratado como ativa (planilha sem a coluna). */
  situacaoCodigo?: string;
  /** Situação em português, ex.: ativa. Vazio é tratado como ativa. */
  situacao?: string;
  /** true = MEI, false = não MEI; null ou ausente = MEI não checado (a origem não trouxe sinal). */
  ehMei?: boolean | null;
}

export type RegraListaLimpa =
  | 'semCelular'
  | 'inativa'
  | 'mei'
  | 'telefoneCompartilhado'
  | 'recebeuNosUltimos90Dias'
  | 'naoAceitouContato';

export const ROTULOS_REGRAS_LISTA_LIMPA: Readonly<Record<RegraListaLimpa, string>> = {
  semCelular: 'sem celular',
  inativa: 'empresa inativa',
  mei: 'MEI',
  telefoneCompartilhado: 'telefone em vários CNPJs',
  recebeuNosUltimos90Dias: 'recebeu nos últimos 90 dias',
  naoAceitouContato: 'não aceitou contato',
};

export interface ResultadoListaLimpa {
  limpas: EmpresaParaListaLimpa[];
  removidasPorRegra: Record<RegraListaLimpa, number>;
  /** Empresas da lista limpa cujo MEI não pôde ser checado; seguem na lista. */
  meiNaoChecado: number;
}

export interface ContextoListaLimpa {
  /** Telefones (E.164) que receberam mensagem nos últimos 90 dias. */
  telefonesRecentes90Dias: ReadonlySet<string>;
  /** Ids das Empresas com Envio recente na Conta (mesmo com outro celular). */
  empresasRecentes90Dias?: ReadonlySet<string>;
  /** Telefones (E.164) da tabela "não aceitou contato" da Conta. */
  naoAceitouContato: ReadonlySet<string>;
  /** Ids das Empresas com Envio em telefone que está em "não aceitou contato". */
  empresasNaoAceitouContato?: ReadonlySet<string>;
}

/** Celular E.164 válido da empresa, ou undefined quando não tem celular. */
export function celularValido(empresa: EmpresaParaListaLimpa): string | undefined {
  const celular = empresa.celular ?? '';
  if (celular.length === 0) return undefined;
  const normalizado = normalizarTelefoneBrasil(celular);
  return normalizado?.ehCelular === true ? normalizado.e164 : undefined;
}

/** Sinal da origem; sem ele, o nome de MEI (raiz do CNPJ na frente) já basta. */
function sinalDeMei(empresa: EmpresaParaListaLimpa): boolean | null {
  if (typeof empresa.ehMei === 'boolean') return empresa.ehMei;
  return nomeIndicaMei(empresa.razaoSocial, empresa.cnpj) ? true : null;
}

function estaAtiva(empresa: EmpresaParaListaLimpa): boolean {
  const codigo = (empresa.situacaoCodigo ?? '').trim().toUpperCase();
  const situacao = (empresa.situacao ?? '').trim().toLowerCase();
  if (codigo.length === 0 && situacao.length === 0) return true;
  return codigo === 'ACTIVE' || situacao === 'ativa';
}

/** Telefones que aparecem em mais de um CNPJ dentro da lista recebida. */
export function telefonesCompartilhados(
  empresas: ReadonlyArray<EmpresaParaListaLimpa>,
): ReadonlySet<string> {
  const cnpjsPorTelefone = new Map<string, Set<string>>();
  for (const empresa of empresas) {
    const celular = celularValido(empresa);
    if (celular === undefined) continue;
    const cnpjs = cnpjsPorTelefone.get(celular) ?? new Set<string>();
    cnpjs.add(empresa.cnpj.replace(/\D/g, ''));
    cnpjsPorTelefone.set(celular, cnpjs);
  }
  const compartilhados = new Set<string>();
  for (const [telefone, cnpjs] of cnpjsPorTelefone) {
    if (cnpjs.size > 1) compartilhados.add(telefone);
  }
  return compartilhados;
}

export function aplicarListaLimpa(
  empresas: ReadonlyArray<EmpresaParaListaLimpa>,
  contexto: ContextoListaLimpa,
): ResultadoListaLimpa {
  const compartilhados = telefonesCompartilhados(empresas);
  const removidasPorRegra: Record<RegraListaLimpa, number> = {
    semCelular: 0,
    inativa: 0,
    mei: 0,
    telefoneCompartilhado: 0,
    recebeuNosUltimos90Dias: 0,
    naoAceitouContato: 0,
  };
  const limpas: EmpresaParaListaLimpa[] = [];
  let meiNaoChecado = 0;
  for (const empresa of empresas) {
    const celular = celularValido(empresa);
    const mei = sinalDeMei(empresa);
    if (celular === undefined) {
      removidasPorRegra.semCelular += 1;
    } else if (!estaAtiva(empresa)) {
      removidasPorRegra.inativa += 1;
    } else if (mei === true) {
      removidasPorRegra.mei += 1;
    } else if (compartilhados.has(celular)) {
      removidasPorRegra.telefoneCompartilhado += 1;
    } else if (
      contexto.telefonesRecentes90Dias.has(celular) ||
      (empresa.id !== undefined && contexto.empresasRecentes90Dias?.has(empresa.id) === true)
    ) {
      removidasPorRegra.recebeuNosUltimos90Dias += 1;
    } else if (
      contexto.naoAceitouContato.has(celular) ||
      (empresa.id !== undefined && contexto.empresasNaoAceitouContato?.has(empresa.id) === true)
    ) {
      removidasPorRegra.naoAceitouContato += 1;
    } else {
      limpas.push(empresa);
      if (mei === null) meiNaoChecado += 1;
    }
  }
  return { limpas, removidasPorRegra, meiNaoChecado };
}
