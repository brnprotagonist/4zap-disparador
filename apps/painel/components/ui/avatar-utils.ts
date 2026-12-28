export type TomAvatar = 1 | 2 | 3 | 4 | 5;

/** Iniciais como no desenho: primeira e segunda palavra com mais de 2 letras. */
export function iniciaisDoNome(nome: string): string {
  const limpo = nome.trim();
  const partes = limpo.split(/\s+/).filter((parte) => parte.length > 2);
  const primeira = partes[0] ?? limpo;
  const segunda = partes[1] ?? '';
  return ((primeira.charAt(0) || '') + (segunda.charAt(0) || '')).toUpperCase();
}

/** Tom do avatar (1..5) escolhido pelo nome, sempre o mesmo para o mesmo nome. */
export function tomDoNome(nome: string): TomAvatar {
  let soma = 0;
  for (const caractere of nome.trim().toLowerCase()) {
    soma += caractere.codePointAt(0) ?? 0;
  }
  return ((soma % 5) + 1) as TomAvatar;
}
