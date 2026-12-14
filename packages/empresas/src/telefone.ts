/**
 * Normaliza um telefone brasileiro para E.164 e diz se é celular.
 *
 * Aceita formato nacional (com ou sem DDD) ou internacional +55.
 * Celular: DDD de 2 dígitos seguido de número de 9 dígitos começando
 * com 9. Fixo (8 dígitos começando de 2 a 5) não é celular.
 */

export interface TelefoneNormalizado {
  /** E.164, ex.: +5511971564144. */
  e164: string;
  /** true quando é celular (9 dígitos começando com 9 depois do DDD). */
  ehCelular: boolean;
}

export function normalizarTelefoneBrasil(valor: string): TelefoneNormalizado | undefined {
  const digitos = valor.replace(/\D/g, '');
  let nacional = digitos;
  if (nacional.startsWith('55') && (nacional.length === 12 || nacional.length === 13)) {
    nacional = nacional.slice(2);
  }
  if (nacional.length !== 10 && nacional.length !== 11) return undefined;
  const ddd = nacional.slice(0, 2);
  const numero = nacional.slice(2);
  if (Number(ddd) < 11 || Number(ddd) > 99) return undefined;
  if (nacional.length === 11) {
    if (!numero.startsWith('9')) return undefined;
    return { e164: `+55${ddd}${numero}`, ehCelular: true };
  }
  if (!/^[2-5]/.test(numero)) return undefined;
  return { e164: `+55${ddd}${numero}`, ehCelular: false };
}

/** Primeiro celular E.164 de uma lista de telefones do CNPJá, se houver. */
export function primeiroCelularE164(
  telefones: ReadonlyArray<{ numero: string; tipoCodigo?: string }> | undefined,
): string | undefined {
  if (!telefones) return undefined;
  for (const telefone of telefones) {
    const normalizado = normalizarTelefoneBrasil(telefone.numero);
    if (normalizado?.ehCelular) return normalizado.e164;
  }
  return undefined;
}
