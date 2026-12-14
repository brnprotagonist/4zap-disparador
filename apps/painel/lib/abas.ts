export interface Aba {
  href: string;
  rotulo: string;
}

// As seis abas do painel (CONTEXT.md). Na primeira versão as páginas são vazias.
export const ABAS: readonly Aba[] = [
  { href: '/empresas', rotulo: 'Empresas' },
  { href: '/listas', rotulo: 'Listas' },
  { href: '/modelos', rotulo: 'Modelos' },
  { href: '/campanhas', rotulo: 'Campanhas' },
  { href: '/respostas', rotulo: 'Respostas' },
  { href: '/numero', rotulo: 'Número' },
];
