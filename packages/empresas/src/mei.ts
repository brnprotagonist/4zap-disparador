/**
 * Sinal de MEI no registro do CNPJá (`company`), na ordem de confiança:
 *
 * 1. `company.simei.optant` (booleano): optante do SIMEI é MEI.
 * 2. `company.nature` (`id` ou `code`, ex.: 2135 ou "213-5"): natureza
 *    jurídica 213-5 (Empresário Individual), a única que o MEI pode ter.
 *    Suposição: sem o SIMEI, todo Empresário Individual é tratado como
 *    MEI, e outra natureza como não MEI.
 * 3. Sem nenhum dos dois: `null` (MEI não checado).
 *
 * Formato dos campos pela documentação do CNPJá
 * (https://cnpja.com/docs/api/cnpj-lookup.md), não confirmado com uma
 * resposta real gravada: a pesquisa pode não trazer o SIMEI.
 */

export const NATUREZA_EMPRESARIO_INDIVIDUAL = '2135';

function ehRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function codigoNatureza(valor: unknown): string | undefined {
  if (!ehRegistro(valor)) return undefined;
  const bruto = valor.id ?? valor.code;
  if (typeof bruto !== 'number' && typeof bruto !== 'string') return undefined;
  const digitos = String(bruto).replace(/\D/g, '');
  return digitos.length === 4 ? digitos : undefined;
}

/** true = MEI, false = não MEI, null = o registro não traz sinal (MEI não checado). */
export function meiDoRegistroCnpja(empresa: unknown): boolean | null {
  if (!ehRegistro(empresa)) return null;
  if (ehRegistro(empresa.simei) && typeof empresa.simei.optant === 'boolean') {
    return empresa.simei.optant;
  }
  const natureza = codigoNatureza(empresa.nature);
  if (natureza !== undefined) return natureza === NATUREZA_EMPRESARIO_INDIVIDUAL;
  return null;
}
