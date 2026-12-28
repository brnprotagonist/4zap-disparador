/**
 * Conferência dos CNAEs sugeridos pela IA contra a tabela oficial do IBGE.
 *
 * Regra: a descrição escrita pela IA decide, e o código só desempata. A IA
 * acerta o nome da atividade e erra o número com frequência ("Açougue" com o
 * código de padaria). Cada item é comparado com a tabela inteira e com os
 * nomes populares; palavra rara pesa mais que palavra comum. Varejo, atacado e
 * fabricação nunca se trocam entre si. Sem descrição parecida, o item é
 * descartado: um público errado custa dinheiro e incomoda quem não interessa.
 */

import { CNAES_OFICIAIS } from './cnaes-oficiais.js';
import { RAMOS_COMUNS } from './ramos-comuns.js';

export interface CnaeComDescricao {
  codigo: string;
  descricao: string;
}

interface CnaeIndexado {
  codigo: string;
  descricao: string;
  /** Palavras da descrição oficial e de cada nome popular, com o peso total. */
  textos: readonly TextoIndexado[];
}

interface TextoIndexado {
  palavras: ReadonlySet<string>;
  peso: number;
}

const POR_CODIGO = new Map<string, string>(CNAES_OFICIAIS);

/** Nota mínima (0 a 1) para aceitar uma atividade pela descrição. */
const MINIMO_PARECIDO = 0.55;
/** Vantagem do código que a IA escreveu: só perde para uma descrição bem mais parecida. */
const VANTAGEM_DO_CODIGO = 0.15;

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

/** "A varejo" e "varejista" dizem o mesmo; idem para atacado. */
const EQUIVALENTES: ReadonlyMap<string, string> = new Map([
  ['varejo', 'varejista'],
  ['atacado', 'atacadista'],
]);

/** Tira o plural simples e a marca de gênero: "plásticas" e "plástico" casam. */
function normalizarPalavra(palavra: string): string {
  const singular = palavra.length > 3 && palavra.endsWith('s') ? palavra.slice(0, -1) : palavra;
  const equivalente = EQUIVALENTES.get(singular);
  if (equivalente !== undefined) return equivalente;
  return singular.length > 4 && /[ao]$/.test(singular) && !singular.endsWith('ista')
    ? singular.slice(0, -1)
    : singular;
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

/** Descrição oficial, cada nome comum e a linha inteira da tabela, que a IA às vezes copia. */
function textosDoCnae(codigo: string, descricao: string): string[] {
  const nomes = RAMOS_COMUNS[codigo] ?? [];
  return [descricao, ...nomes, nomes.join(' ')];
}

const PALAVRAS_POR_CNAE = CNAES_OFICIAIS.map(([codigo, descricao]) => ({
  codigo,
  descricao,
  conjuntos: textosDoCnae(codigo, descricao).map(palavrasChave),
}));

/** Em quantas atividades cada palavra aparece: quanto mais rara, mais ela pesa. */
const FREQUENCIA = new Map<string, number>();
for (const { conjuntos } of PALAVRAS_POR_CNAE) {
  for (const palavra of new Set(conjuntos.flatMap((conjunto) => [...conjunto]))) {
    FREQUENCIA.set(palavra, (FREQUENCIA.get(palavra) ?? 0) + 1);
  }
}

function pesoDaPalavra(palavra: string): number {
  return Math.log((CNAES_OFICIAIS.length + 1) / ((FREQUENCIA.get(palavra) ?? 0) + 1));
}

function indexarTexto(palavras: ReadonlySet<string>): TextoIndexado {
  let peso = 0;
  for (const palavra of palavras) peso += pesoDaPalavra(palavra);
  return { palavras, peso };
}

const INDICE: readonly CnaeIndexado[] = PALAVRAS_POR_CNAE.map(
  ({ codigo, descricao, conjuntos }) => ({
    codigo,
    descricao,
    textos: conjuntos.map(indexarTexto),
  }),
);

const SEGMENTOS = ['varejista', 'atacadista', 'fabricaca'] as const;

function segmentosDiferentes(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  const deA = SEGMENTOS.find((segmento) => a.has(segmento));
  const deB = SEGMENTOS.find((segmento) => b.has(segmento));
  return deA !== undefined && deB !== undefined && deA !== deB;
}

/** Parte do peso que os dois textos têm em comum, de 0 a 1. */
function pontuacao(consulta: TextoIndexado, oficial: TextoIndexado): number {
  if (segmentosDiferentes(consulta.palavras, oficial.palavras)) return 0;
  let comum = 0;
  for (const palavra of consulta.palavras) {
    if (oficial.palavras.has(palavra)) comum += pesoDaPalavra(palavra);
  }
  const total = consulta.peso + oficial.peso;
  return total === 0 ? 0 : (2 * comum) / total;
}

/** Quantos dígitos iniciais os dois códigos têm em comum. */
function prefixoComum(a: string, b: string): number {
  let tamanho = 0;
  while (tamanho < a.length && a[tamanho] === b[tamanho]) tamanho += 1;
  return tamanho;
}

/** Diz se o código de 7 dígitos existe na tabela oficial do IBGE. */
export function cnaeOficialExiste(codigo: string): boolean {
  return POR_CODIGO.has(codigo);
}

/** Descrição oficial em caixa de frase, ou undefined quando o código não existe. */
export function descricaoCnaeOficial(codigo: string): string | undefined {
  return POR_CODIGO.get(codigo);
}

/** Confere um item da IA e devolve o CNAE oficial da descrição, ou undefined se não houver. */
export function corrigirCnaeSugerido(item: CnaeComDescricao): CnaeComDescricao | undefined {
  const consulta = indexarTexto(palavrasChave(item.descricao));
  if (consulta.palavras.size === 0) {
    // Sem texto não há o que comparar: vale o código, se ele existir.
    const oficial = POR_CODIGO.get(item.codigo);
    return oficial === undefined ? undefined : { codigo: item.codigo, descricao: oficial };
  }
  let melhor: CnaeIndexado | undefined;
  let melhorNota = MINIMO_PARECIDO;
  for (const cnae of INDICE) {
    const parecida = Math.max(...cnae.textos.map((texto) => pontuacao(consulta, texto)));
    if (parecida < MINIMO_PARECIDO) continue;
    const nota = parecida + (cnae.codigo === item.codigo ? VANTAGEM_DO_CODIGO : 0);
    // No empate vale o código mais próximo do que a IA sugeriu.
    const desempata =
      nota === melhorNota &&
      (melhor === undefined ||
        prefixoComum(cnae.codigo, item.codigo) > prefixoComum(melhor.codigo, item.codigo));
    if (nota > melhorNota || desempata) {
      melhor = cnae;
      melhorNota = nota;
    }
  }
  return melhor && { codigo: melhor.codigo, descricao: melhor.descricao };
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
