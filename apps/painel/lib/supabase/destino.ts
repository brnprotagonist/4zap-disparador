// Destino depois do login. Sem `next` explícito vai para "/", e a página "/"
// escolhe a primeira aba visível para a Conta (nem toda Conta tem Empresas).
export function destinoSeguro(valor: string | null): string {
  if (valor && valor.startsWith('/') && !valor.startsWith('//') && valor !== '/login') {
    return valor;
  }
  return '/';
}
