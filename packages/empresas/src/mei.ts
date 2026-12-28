/**
 * Sinal de MEI no registro do CNPJá (`company`), na ordem de confiança:
 *
 * 1. `company.taxRegime.type.code`: SIMPLES_NACIONAL_SIMEI é MEI, e qualquer
 *    outro regime não é.
 * 2. `company.legalNature.code`: sem o regime, a natureza 213-5 (Empresário
 *    Individual), a única que o MEI pode ter, é tratada como MEI, e outra
 *    natureza como não MEI.
 * 3. Sem nenhum dos dois: `null` (MEI não checado).
 *
 * Campos conferidos com respostas reais de /v2/establishments em 2026-12-28.
 */

export const NATUREZA_EMPRESARIO_INDIVIDUAL = '2135';
const REGIME_MEI = 'SIMPLES_NACIONAL_SIMEI';

/** Regimes que não são MEI, no filtro `company.taxRegime.type.code.in` da pesquisa. */
export const REGIMES_SEM_MEI: readonly string[] = [
  'SIMPLES_NACIONAL',
  'PRESUMED_PROFIT',
  'ACTUAL_PROFIT',
  'ARBITRATED_PROFIT',
];

function ehRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function codigoDe(valor: unknown): string | undefined {
  if (!ehRegistro(valor)) return undefined;
  const { code } = valor;
  return typeof code === 'string' && code.length > 0 ? code : undefined;
}

/** true = MEI, false = não MEI, null = o registro não traz sinal (MEI não checado). */
export function meiDoRegistroCnpja(empresa: unknown): boolean | null {
  if (!ehRegistro(empresa)) return null;
  const regime = ehRegistro(empresa.taxRegime) ? codigoDe(empresa.taxRegime.type) : undefined;
  if (regime !== undefined) return regime === REGIME_MEI;
  const natureza = codigoDe(empresa.legalNature);
  if (natureza !== undefined) return natureza === NATUREZA_EMPRESARIO_INDIVIDUAL;
  return null;
}

/**
 * A Receita registra o MEI com a raiz do CNPJ no nome: "65.232.287 FULANO DE
 * TAL". Serve para planilhas que não trazem a coluna de MEI.
 */
export function nomeIndicaMei(razaoSocial: string, cnpj: string): boolean {
  const raiz = /^(\d{2})\.?(\d{3})\.?(\d{3})\s+\S/.exec(razaoSocial.trim());
  return raiz !== null && cnpj.replace(/\D/g, '').startsWith(raiz.slice(1).join(''));
}
