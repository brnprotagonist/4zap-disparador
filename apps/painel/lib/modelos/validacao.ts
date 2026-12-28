/**
 * Validação de um Modelo (CONTEXT.md), compartilhada entre o formulário
 * (navegador) e a rota de API (servidor). A regra de produto inviolável
 * "marketing nunca se disfarça de utilidade" é aplicada aqui: texto com
 * cara de promoção/oferta não pode ser salvo como categoria utilidade.
 */

/** Frase discreta de saída com que todo Modelo termina (spec, Modelos). */
export const FRASE_SAIDA = 'Se não for do seu interesse, é só me avisar.';

export const LIMITE_LEGENDA = 1024;

export const IDIOMA_MODELO = 'pt_BR';

/**
 * Palavras de promoção/oferta. Lista simples e explícita (sem acento,
 * minúsculas): se aparecerem no texto, o Modelo é marketing — categorizar
 * como utilidade é recusado pelo servidor.
 */
export const TERMOS_PROMOCIONAIS: readonly string[] = [
  'promocao',
  'promocional',
  'oferta',
  'desconto',
  'cupom',
  '% off',
  'gratis',
  'compre',
  'imperdivel',
  'aproveite',
  'ganhe',
  'brinde',
  'liquidacao',
  'preco baixo',
  'frete gratis',
  'novidade',
  'venda',
];

export type CategoriaEscolhida = 'marketing' | 'utilidade';

export interface EntradaModelo {
  nome: string;
  categoria: CategoriaEscolhida;
  imagemUrl: string;
  legenda: string;
  balao2?: string;
  balao3?: string;
  /** Modelos não têm botões; um array não vazio é recusado. */
  botoes?: unknown[];
}

export interface ModeloValidado {
  nome: string;
  categoria: CategoriaEscolhida;
  imagemUrl: string;
  legenda: string;
  balao2: string | null;
  balao3: string | null;
}

export type ResultadoValidacao =
  { ok: true; valor: ModeloValidado } | { ok: false; erros: string[] };

function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Termos promocionais encontrados no texto (lista vazia = nenhum). */
export function termosPromocionaisEm(texto: string): string[] {
  const normalizado = semAcento(texto);
  return TERMOS_PROMOCIONAIS.filter((termo) => normalizado.includes(termo));
}

/** Acrescenta a frase discreta de saída ao fim do texto, se ela faltar. */
export function garantirFraseSaida(texto: string): string {
  const limpo = texto.trim();
  if (limpo.endsWith(FRASE_SAIDA)) return limpo;
  if (limpo.length === 0) return FRASE_SAIDA;
  return `${limpo} ${FRASE_SAIDA}`;
}

function ehUrlHttp(texto: string): boolean {
  try {
    const url = new URL(texto);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validarModelo(entrada: EntradaModelo): ResultadoValidacao {
  const erros: string[] = [];

  const nome = entrada.nome.trim();
  if (!/^[a-z0-9_]{3,64}$/.test(nome)) {
    erros.push(
      'Nome da mensagem inválido: use só letras minúsculas, números e _ (3 a 64 caracteres), por exemplo promocoes_outubro.',
    );
  }

  if (entrada.categoria !== 'marketing' && entrada.categoria !== 'utilidade') {
    erros.push('Categoria inválida: escolha marketing ou utilidade.');
  }

  const imagemUrl = entrada.imagemUrl.trim();
  if (imagemUrl.length === 0 || !ehUrlHttp(imagemUrl)) {
    erros.push('Foto do cabeçalho obrigatória: informe uma URL pública http(s) da imagem.');
  }

  const legenda = entrada.legenda.trim();
  if (legenda.length === 0) {
    erros.push('Legenda obrigatória: escreva o texto completo do 1º balão.');
  } else if (legenda.length > LIMITE_LEGENDA) {
    erros.push(
      `Legenda com ${legenda.length} caracteres: o máximo é ${LIMITE_LEGENDA}. Encurte o texto.`,
    );
  }
  if (!legenda.endsWith(FRASE_SAIDA)) {
    erros.push(`A mensagem termina com a frase discreta de saída: "${FRASE_SAIDA}"`);
  }

  const balao2 = (entrada.balao2 ?? '').trim() || null;
  const balao3 = (entrada.balao3 ?? '').trim() || null;
  if (balao2 !== null && balao2.length > LIMITE_LEGENDA) {
    erros.push(`2º balão com ${balao2.length} caracteres: o máximo é ${LIMITE_LEGENDA}.`);
  }
  if (balao3 !== null && balao3.length > LIMITE_LEGENDA) {
    erros.push(`3º balão com ${balao3.length} caracteres: o máximo é ${LIMITE_LEGENDA}.`);
  }
  if (balao3 !== null && balao2 === null) {
    erros.push('O 3º balão só pode existir com o 2º balão preenchido.');
  }

  if (entrada.botoes !== undefined && entrada.botoes.length > 0) {
    erros.push('A mensagem não tem botões: remova os botões.');
  }

  // Marketing nunca se disfarça de utilidade: texto promocional recusado
  // quando a categoria escolhida é utilidade (que é só assunto de pedido).
  if (entrada.categoria === 'utilidade') {
    const textos = [legenda, balao2 ?? '', balao3 ?? ''];
    const achados = [...new Set(textos.flatMap((texto) => termosPromocionaisEm(texto)))];
    if (achados.length > 0) {
      erros.push(
        `Texto com cara de promoção/oferta (${achados.join(', ')}) não pode ser utilidade. ` +
          'Utilidade é só assunto de pedido (orçamento enviado, pedido confirmado, entrega). ' +
          'Marque como marketing.',
      );
    }
  }

  if (erros.length > 0) {
    return { ok: false, erros };
  }
  return {
    ok: true,
    valor: {
      nome,
      categoria: entrada.categoria,
      imagemUrl,
      legenda,
      balao2,
      balao3,
    },
  };
}
