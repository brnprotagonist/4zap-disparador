import type { Recurso } from './conta/recursos';

export interface Aba {
  href: string;
  rotulo: string;
}

// As seis abas do painel novo (docs/product/painel-novo/README.md), nesta ordem.
// A Busca de empresas (/empresas) saiu do menu; a página continua existindo.
export const ABAS: readonly Aba[] = [
  { href: '/hoje', rotulo: 'Hoje' },
  { href: '/campanhas', rotulo: 'Disparos' },
  { href: '/listas', rotulo: 'Operações' },
  { href: '/modelos', rotulo: 'Mensagens' },
  { href: '/respostas', rotulo: 'Respostas' },
  { href: '/numero', rotulo: 'Número' },
];

// A busca de CNPJ deixou de ser aba. O parâmetro continua para quem já pergunta
// pelos recursos da Conta (e para uma aba futura condicionada a recurso).
export function abasVisiveis(recursos: readonly Recurso[]): Aba[] {
  void recursos;
  return [...ABAS];
}

/** Destino de "/" e do login: a aba Hoje. */
export function abaInicial(recursos: readonly Recurso[] = []): string {
  return abasVisiveis(recursos)[0]?.href ?? '/hoje';
}

/** Href da aba que fica destacada na rota; /empresas destaca Operações. */
export function abaAtivaParaRota(rota: string): string | null {
  const rotaNormalizada = rota === '/empresas' || rota.startsWith('/empresas/') ? '/listas' : rota;
  return (
    ABAS.find((aba) => rotaNormalizada === aba.href || rotaNormalizada.startsWith(`${aba.href}/`))
      ?.href ?? null
  );
}
