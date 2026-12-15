import type { Recurso } from './conta/recursos';

export interface Aba {
  href: string;
  rotulo: string;
  /** Aba que só existe para Contas com este recurso (admin da plataforma liga). */
  recurso?: Recurso;
}

// As seis abas do painel (CONTEXT.md). Na primeira versão as páginas são vazias.
export const ABAS: readonly Aba[] = [
  { href: '/empresas', rotulo: 'Empresas', recurso: 'busca_cnpj' },
  { href: '/listas', rotulo: 'Listas' },
  { href: '/modelos', rotulo: 'Modelos' },
  { href: '/campanhas', rotulo: 'Campanhas' },
  { href: '/respostas', rotulo: 'Respostas' },
  { href: '/numero', rotulo: 'Número' },
];

/** As abas que a Conta enxerga: as que dependem de recurso só com o recurso ligado. */
export function abasVisiveis(recursos: readonly Recurso[]): Aba[] {
  return ABAS.filter((aba) => aba.recurso === undefined || recursos.includes(aba.recurso));
}

/** Destino de "/" e do login: a primeira aba que a Conta enxerga. */
export function abaInicial(recursos: readonly Recurso[]): string {
  return abasVisiveis(recursos)[0]?.href ?? '/listas';
}
