/**
 * Custo previsto antes de confirmar o disparo (regra inviolável do
 * produto): marketing ~R$ 0,32 e utilidade ~R$ 0,035 por mensagem
 * entregue, multiplicados pela quantidade e pelo número de balões
 * (cada balão é cobrado separado). Valores em centavos para não sofrer
 * com ponto flutuante.
 *
 * Também o limite do plano grátis da Kapso: 2.000 mensagens por mês
 * (enviadas + recebidas), lido do canal antes de confirmar.
 */

export const LIMITE_REGRAS = 250;
export const LIMITE_KAPSO_MES = 2000;

export const CUSTO_POR_BALAO_CENTAVOS: Readonly<Record<'marketing' | 'utilidade', number>> = {
  marketing: 32,
  utilidade: 3.5,
};

export interface PrevisaoCusto {
  categoria: 'marketing' | 'utilidade';
  quantidade: number;
  baloes: number;
  /** Custo por balão entregue, em centavos. */
  custoPorBalaoCentavos: number;
  /** Total previsto em centavos (quantidade × balões × custo por balão). */
  totalCentavos: number;
  /** Mensagens faturáveis previstas (quantidade × balões). */
  mensagensPrevistas: number;
}

export function calcularCustoPrevisto(entrada: {
  categoria: 'marketing' | 'utilidade';
  quantidade: number;
  baloes: number;
}): PrevisaoCusto {
  const { categoria, quantidade, baloes } = entrada;
  const custoPorBalaoCentavos = CUSTO_POR_BALAO_CENTAVOS[categoria];
  return {
    categoria,
    quantidade,
    baloes,
    custoPorBalaoCentavos,
    totalCentavos: custoPorBalaoCentavos * quantidade * baloes,
    mensagensPrevistas: quantidade * baloes,
  };
}

/** Formata centavos como reais, ex.: R$ 80,00. */
export function formatarReais(totalCentavos: number): string {
  return (totalCentavos / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

/**
 * Preço por balão em reais, sem arredondar centavos fracionados da utilidade
 * (ex.: R$ 0,035). Compartilhado com o formulário de Modelo.
 */
export function formatarPrecoPorBalao(centavos: number): string {
  return (centavos / 100)
    .toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    })
    .replace(/\u00a0/g, ' ');
}

/**
 * Categoria que a Meta cobra: a aprovada, quando já existe; senão a
 * declarada no cadastro do modelo.
 */
export function categoriaDoCusto(modelo: {
  categoria: string;
  categoriaAprovada: string | null;
}): 'marketing' | 'utilidade' {
  const aprovada = modelo.categoriaAprovada;
  if (aprovada === 'marketing' || aprovada === 'utilidade') return aprovada;
  return modelo.categoria === 'utilidade' ? 'utilidade' : 'marketing';
}
