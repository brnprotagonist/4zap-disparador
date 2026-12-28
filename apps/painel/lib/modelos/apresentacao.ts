/**
 * Apresentação da tela de Mensagens: rótulos e tons dos status reais do
 * Modelo, categoria aprovada e os balões da prévia. Helpers puros, sem JSX
 * nem imports com alias, para rodar no Vitest.
 */

import type { ModeloGuardado } from './tipos';
import { garantirFraseSaida, termosPromocionaisEm } from './validacao';

export type TomStatus = 'sucesso' | 'info' | 'perigo' | 'aviso';

export interface ApresentacaoStatus {
  rotulo: string;
  tom: TomStatus;
}

const STATUS: Record<ModeloGuardado['status'], ApresentacaoStatus> = {
  aprovado: { rotulo: 'Aprovada', tom: 'sucesso' },
  pendente: { rotulo: 'Em análise', tom: 'info' },
  reprovado: { rotulo: 'Recusada', tom: 'perigo' },
  desconhecido: { rotulo: 'Pausada', tom: 'aviso' },
};

/** Só os status que existem de verdade (StatusModelo): sem "Qualidade baixa". */
export function apresentarStatus(status: ModeloGuardado['status']): ApresentacaoStatus {
  return STATUS[status] ?? { rotulo: 'Pausada', tom: 'aviso' };
}

export function rotuloCategoria(categoria: string | null): string {
  switch (categoria) {
    case 'marketing':
      return 'Marketing';
    case 'utilidade':
      return 'Utilidade';
    case 'autenticacao':
      return 'Autenticação';
    case 'desconhecida':
      return 'Desconhecida';
    default:
      return '—';
  }
}

/** A Meta pode aprovar numa categoria diferente da escolhida (reclassificação). */
export function categoriaFoiReclassificada(modelo: {
  categoria: string;
  categoriaAprovada: string | null;
}): boolean {
  const aprovada = modelo.categoriaAprovada;
  return aprovada !== null && aprovada !== 'desconhecida' && aprovada !== modelo.categoria;
}

export interface BalaoPrevia {
  texto: string;
  imagemUrl: string | null;
}

/**
 * Monta os balões da prévia a partir dos campos do Modelo. O 1º balão leva a
 * foto; os extras só entram quando têm texto. A frase de saída é garantida
 * no 1º balão.
 */
export function baloesDaPrevia(entrada: {
  imagemUrl: string;
  legenda: string;
  balao2?: string | null;
  balao3?: string | null;
}): BalaoPrevia[] {
  const imagem = entrada.imagemUrl.trim();
  const legenda = entrada.legenda.trim();
  const baloes: BalaoPrevia[] = [
    {
      texto: legenda.length > 0 ? garantirFraseSaida(legenda) : '',
      imagemUrl: imagem.length > 0 ? imagem : null,
    },
  ];
  const balao2 = (entrada.balao2 ?? '').trim();
  const balao3 = (entrada.balao3 ?? '').trim();
  if (balao2.length > 0) baloes.push({ texto: balao2, imagemUrl: null });
  if (balao3.length > 0) baloes.push({ texto: balao3, imagemUrl: null });
  return baloes;
}

/** Estado da foto da prévia no navegador (checagem local, sem buscar no servidor). */
export type StatusFotoPrevia = 'sem-url' | 'carregando' | 'carregada' | 'erro';

export const MENSAGEM_FOTO_NAO_ABRIU =
  'A foto não abriu. Confira o link: ele precisa ser público e terminar numa imagem.';

export const TEXTO_FOTO_NAO_ENCONTRADA = 'Foto não encontrada';

/** A foto precisa ter carregado na prévia para a mensagem poder ser enviada. */
export function fotoImpedeEnvio(status: StatusFotoPrevia): boolean {
  return status === 'carregando' || status === 'erro';
}

/** Erro do campo de foto enquanto a imagem não carregou ou falhou ao abrir. */
export function mensagemFotoPendente(
  imagemUrl: string,
  status: StatusFotoPrevia,
): string | undefined {
  return imagemUrl.trim().length > 0 && fotoImpedeEnvio(status)
    ? MENSAGEM_FOTO_NAO_ABRIU
    : undefined;
}

/** Categoria escolhida no formulário para os textos informados. */
export function textoPareceOferta(
  categoria: 'marketing' | 'utilidade',
  textos: readonly string[],
): boolean {
  if (categoria !== 'utilidade') return false;
  return termosPromocionaisEm(textos.join(' ')).length > 0;
}
