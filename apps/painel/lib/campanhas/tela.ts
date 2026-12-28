/**
 * Helpers puros da tela "Disparos": rótulo e tom do status, descrição da
 * linha (Mensagem, datas, respostas, motivo da pausa) e o texto da
 * confirmação de cancelamento/retomada. Sem dados de exemplo.
 */

import { plural } from '../painel/plural';
import { formatarDiaMes } from './formulario';
import type { CampanhaGuardada, StatusCampanha } from './tipos';

export type TomStatusTela = 'neutro' | 'info' | 'aviso' | 'perigo' | 'sucesso';

export interface AparenciaStatus {
  rotulo: string;
  tom: TomStatusTela;
}

export const APARENCIA_STATUS_DISPARO: Readonly<Record<StatusCampanha, AparenciaStatus>> = {
  ativa: { rotulo: 'Enviando', tom: 'info' },
  pausada: { rotulo: 'Pausado', tom: 'aviso' },
  parada: { rotulo: 'Parado', tom: 'perigo' },
  concluida: { rotulo: 'Concluído', tom: 'sucesso' },
  cancelada: { rotulo: 'Cancelado', tom: 'neutro' },
};

export const AVISO_PAUSA_PADRAO =
  'Pausas automáticas acontecem com qualidade amarela ou limite da Meta (erros 131048/131049).';

export function faixaDeDias(primeiroDia: string | null, ultimoDia: string | null): string {
  const primeiro = primeiroDia ? formatarDiaMes(primeiroDia) : '';
  const ultimo = ultimoDia ? formatarDiaMes(ultimoDia) : '';
  if (primeiro && ultimo && primeiro !== ultimo) return `${primeiro} a ${ultimo}`;
  return primeiro || ultimo;
}

/** Linha da lista: motivo da pausa (quando há), Mensagem, datas e respostas. */
export function descricaoDoDisparo(campanha: CampanhaGuardada): string {
  const partes: string[] = [];
  const motivo = campanha.avisoPausa?.trim().replace(/\.+$/, '');
  if (motivo) partes.push(motivo);
  partes.push(campanha.mensagem);
  const datas = faixaDeDias(campanha.primeiroDia, campanha.ultimoDia);
  if (datas) partes.push(datas);
  partes.push(plural(campanha.respostas, 'resposta', 'respostas'));
  return partes.join(', ');
}

/** Quantas mensagens ainda não saíram e não serão enviadas ao cancelar. */
export function mensagensRestantes(
  campanha: Pick<CampanhaGuardada, 'quantidade' | 'enviadas'>,
): number {
  return Math.max(0, campanha.quantidade - campanha.enviadas);
}

export function textoCancelamento(restantes: number): string {
  const total = Math.max(0, Math.floor(restantes));
  return `${plural(total, 'mensagem não será enviada.', 'mensagens não serão enviadas.')}`;
}

export function textoConfirmacaoRetomada(avisoPausa: string | null): string {
  const motivo = avisoPausa?.trim();
  if (!motivo) return 'Se continuar assim, o disparo pausa de novo.';
  const frase = /[.!?]$/.test(motivo) ? motivo : `${motivo}.`;
  return `${frase} Se continuar assim, o disparo pausa de novo.`;
}

export function textoSucessoDisparo(
  quantidade: number,
  primeiroDia: string,
): {
  titulo: string;
  detalhe: string;
} {
  const dia = formatarDiaMes(primeiroDia);
  return {
    titulo: plural(quantidade, 'mensagem na fila', 'mensagens na fila'),
    detalhe: dia ? `Começa em ${dia}, às 9h.` : 'Começa no próximo dia útil, às 9h.',
  };
}
