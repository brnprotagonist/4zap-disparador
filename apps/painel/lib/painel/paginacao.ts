/**
 * O PostgREST do Supabase corta cada resposta em `max_rows` linhas (1.000
 * por padrão), mesmo com `.limit()` maior. Leituras que podem passar disso
 * pedem páginas com `.range()` até vir uma página incompleta.
 */

export const TAMANHO_PAGINA = 1000;
export const TAMANHO_BLOCO_IDS = 200;

export interface Pagina<T> {
  data: T[] | readonly T[] | null;
  error: { message: string } | null;
}

export async function lerTodasAsPaginas<T>(
  descricao: string,
  pagina: (de: number, ate: number) => PromiseLike<Pagina<T>>,
): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += TAMANHO_PAGINA) {
    const { data, error } = await pagina(de, de + TAMANHO_PAGINA - 1);
    if (error) throw new Error(`Falha ao ler ${descricao}: ${error.message}`);
    const linhas = data ?? [];
    todas.push(...linhas);
    if (linhas.length < TAMANHO_PAGINA) return todas;
  }
}

export function emBlocos<T>(itens: readonly T[], tamanho = TAMANHO_BLOCO_IDS): T[][] {
  const unicos = [...new Set(itens)];
  const blocos: T[][] = [];
  for (let inicio = 0; inicio < unicos.length; inicio += tamanho) {
    blocos.push(unicos.slice(inicio, inicio + tamanho));
  }
  return blocos;
}
