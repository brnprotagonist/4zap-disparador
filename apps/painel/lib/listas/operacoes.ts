import { normalizarTelefoneBrasil } from '@4zap/empresas';
import { plural } from '../painel/plural';
import { mascararTelefone } from '../telefone.js';

/** Caminho do disparo novo a partir de uma Lista (Operação). */
export function caminhoDisparo(listaId: string): string {
  return `/campanhas?novo=1&lista=${encodeURIComponent(listaId)}`;
}

export function rotuloEmpresas(quantidade: number): string {
  return plural(quantidade, 'empresa', 'empresas');
}

export function rotuloBloqueados(quantidade: number): string {
  return plural(quantidade, 'bloqueado', 'bloqueados');
}

export function rotuloProntas(quantidade: number): string {
  return plural(quantidade, 'pronta', 'prontas');
}

export interface ListaComEmpresas {
  id: string;
  quantidadeEmpresas: number;
}

export interface ResumoUniao {
  quantidadeListas: number;
  totalEmpresas: number;
  observacao: string;
  rotuloTotal: string;
}

/** Soma as Empresas das Listas escolhidas; ids repetidos contam uma vez. */
export function resumoUniao(
  listas: readonly ListaComEmpresas[],
  ids: readonly string[],
): ResumoUniao {
  const selecionadas = new Set(ids);
  const escolhidas = listas.filter((lista) => selecionadas.has(lista.id));
  const totalEmpresas = escolhidas.reduce((total, lista) => total + lista.quantidadeEmpresas, 0);
  const quantidadeListas = escolhidas.length;
  return {
    quantidadeListas,
    totalEmpresas,
    observacao: plural(quantidadeListas, 'lista', 'listas'),
    rotuloTotal: rotuloEmpresas(totalEmpresas),
  };
}

export interface ResumoPlanilha {
  observacao: string;
  rotuloTotal: string;
}

export function resumoPlanilha(aceitas: number, recusadas: number): ResumoPlanilha {
  return {
    observacao: recusadas > 0 ? plural(recusadas, 'recusada', 'recusadas') : 'Todas aceitas',
    rotuloTotal: rotuloEmpresas(aceitas),
  };
}

/** Frase da prévia do CSV com singular e plural corretos. */
export function resumoPreviaCsv(totalLinhas: number, aceitas: number, recusadas: number): string {
  return `${plural(totalLinhas, 'linha', 'linhas')}: ${plural(
    aceitas,
    'aceita',
    'aceitas',
  )}, ${plural(recusadas, 'recusada', 'recusadas')}.`;
}

export function podeCriarOperacao(nome: string, quantidadeEmpresas: number): boolean {
  return nome.trim().length > 0 && quantidadeEmpresas > 0;
}

export function deveAbrirBuscaInicial(
  podeBuscar: boolean,
  buscar: string | string[] | undefined,
): boolean {
  if (!podeBuscar) return false;
  return Array.isArray(buscar) ? buscar.includes('1') : buscar === '1';
}

const CANDIDATO_TELEFONE =
  /(?<!\d)(?:\+?55[\s.-]*)?(?:\(?\d{2}\)?[\s.-]*)?\d{4,5}[\s.-]?\d{4}(?!\d)/g;

/** Mascara telefones reconhecíveis dentro de um texto (ex.: linha crua recusada). */
export function mascararTelefonesNoTexto(texto: string): string {
  return texto.replace(CANDIDATO_TELEFONE, (trecho) =>
    normalizarTelefoneBrasil(trecho) ? mascararTelefone(trecho) : trecho,
  );
}
