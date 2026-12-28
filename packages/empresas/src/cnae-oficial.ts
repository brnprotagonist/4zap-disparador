/**
 * Conferência dos CNAEs sugeridos pela IA contra a tabela oficial do IBGE.
 *
 * Regra: o código só vale se existir na tabela oficial e a descrição oficial
 * bater com a descrição que a IA mandou. Quando não bate, procura-se a
 * subclasse cuja descrição oficial melhor casa com o texto da IA, primeiro
 * na mesma classe (4 primeiros dígitos) e depois na tabela inteira. Sem
 * candidato acima do mínimo, o item é descartado. A descrição devolvida é
 * sempre a oficial, em caixa de frase.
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

/** Descrição considerada igual à oficial quando o texto normalizado casa muito. */
const MINIMO_MESMO_CODIGO = 0.7;
/** Nota mínima para aceitar outra subclasse como correção do texto da IA. */
const MINIMO_BUSCA = 0.4;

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
  aceitar: (cnae: CnaeIndexado) => boolean,
): CnaeIndexado | undefined {
  let melhor: CnaeIndexado | undefined;
  let melhorNota = -1;
  for (const cnae of INDICE) {
    if (!aceitar(cnae)) continue;
    const nota = pontuacao(consulta, cnae.palavras);
    if (nota < MINIMO_BUSCA) continue;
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
  if (consulta.size === 0) return undefined;

  const descricaoDoCodigo = POR_CODIGO.get(item.codigo);
  if (descricaoDoCodigo !== undefined) {
    const oficial = palavrasChave(descricaoDoCodigo);
    if (pontuacao(consulta, oficial) >= MINIMO_MESMO_CODIGO) {
      return { codigo: item.codigo, descricao: descricaoDoCodigo };
    }
  }

  const classe = item.codigo.slice(0, 4);
  const naClasse = melhorCandidato(
    consulta,
    (cnae) => cnae.codigo !== item.codigo && cnae.codigo.startsWith(classe),
  );
  const escolhido = naClasse ?? melhorCandidato(consulta, (cnae) => cnae.codigo !== item.codigo);
  return escolhido === undefined
    ? undefined
    : { codigo: escolhido.codigo, descricao: escolhido.descricao };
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
