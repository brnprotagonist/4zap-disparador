/** Quantidade com o substantivo no singular (1) ou no plural. */
export function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}
