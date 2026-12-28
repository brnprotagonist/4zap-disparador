/**
 * Conferência dos CNAEs sugeridos pela IA contra a tabela oficial do IBGE.
 *
 * Regra: um código que existe vale, e a pessoa vê a descrição oficial dele.
 * Ele só é trocado quando outra subclasse da mesma classe (4 primeiros
 * dígitos) descreve quase exatamente o texto da IA: é o caso de código
 * vizinho trocado. A IA escreve nomes soltos ("Lojas de roupas"), então texto
 * diferente do oficial não prova erro. Um código inexistente é procurado na
 * mesma classe e, com texto quase igual, na tabela inteira; sem candidato, o
 * item é descartado.
 */

import { CNAES_OFICIAIS } from './cnaes-oficiais.js';

export interface CnaeComDescricao {
  codigo: string;
  descricao: string;
}

interface CnaeIndexado {
  codigo: string;
  descricao: string;
  palavras: ReadonlySet<string>;
}

const POR_CODIGO = new Map<string, string>(CNAES_OFICIAIS);

/** Nota de um texto quase igual ao oficial: basta para trocar de código. */
const MINIMO_QUASE_IGUAL = 0.7;
/** Nota mínima na mesma classe quando o código da IA não existe. */
const MINIMO_MESMA_CLASSE = 0.4;

const PALAVRAS_VAZIAS = new Set([
  'a',
  'o',
  'as',
  'os',
  'um',
  'uma',
  'uns',
  'umas',
  'de',
  'da',
  'do',
  'das',
  'dos',
  'e',
  'em',
  'no',
  'na',
  'nos',
  'nas',
  'ao',
  'aos',
  'com',
  'sem',
  'para',
  'por',
  'ou',
]);

function normalizarPalavra(palavra: string): string {
  return palavra.length > 3 && palavra.endsWith('s') ? palavra.slice(0, -1) : palavra;
}

/** Palavras significativas, sem acento, sem plural simples e sem repetição. */
function palavrasChave(texto: string): ReadonlySet<string> {
  const semAcento = texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/ç/g, 'c');
  const palavras = semAcento
    .split(/[^a-z0-9]+/)
    .map(normalizarPalavra)
    .filter((palavra) => palavra.length > 1 && !PALAVRAS_VAZIAS.has(palavra));
  return new Set(palavras);
}

const INDICE: readonly CnaeIndexado[] = CNAES_OFICIAIS.map(([codigo, descricao]) => ({
  codigo,
  descricao,
  palavras: palavrasChave(descricao),
}));

function pontuacao(consulta: ReadonlySet<string>, oficial: ReadonlySet<string>): number {
  if (consulta.size === 0 || oficial.size === 0) return 0;
  let comuns = 0;
  for (const palavra of consulta) {
    if (oficial.has(palavra)) comuns += 1;
  }
  if (comuns === 0) return 0;
  return (2 * comuns) / (consulta.size + oficial.size);
}

function melhorCandidato(
  consulta: ReadonlySet<string>,
  minimo: number,
  aceitar: (cnae: CnaeIndexado) => boolean,
): CnaeIndexado | undefined {
  let melhor: CnaeIndexado | undefined;
  let melhorNota = -1;
  for (const cnae of INDICE) {
    if (!aceitar(cnae)) continue;
    const nota = pontuacao(consulta, cnae.palavras);
    if (nota < minimo) continue;
    if (
      nota > melhorNota ||
      (nota === melhorNota && melhor !== undefined && cnae.codigo < melhor.codigo)
    ) {
      melhor = cnae;
      melhorNota = nota;
    }
  }
  return melhor;
}

/** Diz se o código de 7 dígitos existe na tabela oficial do IBGE. */
export function cnaeOficialExiste(codigo: string): boolean {
  return POR_CODIGO.has(codigo);
}

/** Descrição oficial em caixa de frase, ou undefined quando o código não existe. */
export function descricaoCnaeOficial(codigo: string): string | undefined {
  return POR_CODIGO.get(codigo);
}

/** Confere um item da IA e devolve o CNAE oficial corrigido, ou undefined se não houver. */
export function corrigirCnaeSugerido(item: CnaeComDescricao): CnaeComDescricao | undefined {
  const consulta = palavrasChave(item.descricao);
  const mesmaClasse = (cnae: CnaeIndexado) => cnae.codigo.startsWith(item.codigo.slice(0, 4));

  const oficial = POR_CODIGO.get(item.codigo);
  if (oficial !== undefined) {
    const vizinho = melhorCandidato(consulta, MINIMO_QUASE_IGUAL, mesmaClasse);
    const trocar =
      vizinho !== undefined &&
      pontuacao(consulta, vizinho.palavras) > pontuacao(consulta, palavrasChave(oficial));
    return trocar
      ? { codigo: vizinho.codigo, descricao: vizinho.descricao }
      : { codigo: item.codigo, descricao: oficial };
  }

  const escolhido =
    melhorCandidato(consulta, MINIMO_MESMA_CLASSE, mesmaClasse) ??
    melhorCandidato(consulta, MINIMO_QUASE_IGUAL, () => true);
  return escolhido && { codigo: escolhido.codigo, descricao: escolhido.descricao };
}

/** Confere a lista inteira da IA e remove códigos repetidos, preservando a ordem. */
export function corrigirCnaesSugeridos(itens: readonly CnaeComDescricao[]): CnaeComDescricao[] {
  const corrigidos: CnaeComDescricao[] = [];
  const vistos = new Set<string>();
  for (const item of itens) {
    const corrigido = corrigirCnaeSugerido(item);
    if (corrigido === undefined || vistos.has(corrigido.codigo)) continue;
    vistos.add(corrigido.codigo);
    corrigidos.push(corrigido);
  }
  return corrigidos;
}

/** Códigos da lista que não existem na tabela oficial, na ordem recebida. */
export function cnaesForaDaTabela(codigos: readonly string[]): string[] {
  return codigos.filter((codigo) => !cnaeOficialExiste(codigo));
}
