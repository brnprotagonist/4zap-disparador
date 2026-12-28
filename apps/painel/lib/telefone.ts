import { normalizarTelefoneBrasil } from '@4zap/empresas';

/**
 * Mostra o telefone sem expor todos os dígitos.
 * Celular brasileiro: "(11) 9••••-1234".
 * Fixo brasileiro: "(11) ••••-1234".
 * Qualquer número fora do Brasil: só os 4 últimos dígitos depois de "••••".
 */
export function mascararTelefone(e164: string): string {
  const normalizado = normalizarTelefoneBrasil(e164);
  if (normalizado) {
    const nacional = normalizado.e164.slice(3);
    const ddd = nacional.slice(0, 2);
    const numero = nacional.slice(2);
    if (normalizado.ehCelular) {
      return `(${ddd}) ${numero.slice(0, 1)}••••-${numero.slice(-4)}`;
    }
    return `(${ddd}) ••••-${numero.slice(-4)}`;
  }
  const digitos = e164.replace(/\D/g, '');
  return `••••${digitos.slice(-4)}`;
}
