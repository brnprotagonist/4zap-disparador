/**
 * Tipos da aba Respostas (CONTEXT.md: Resposta). A classificação é o
 * rótulo da IA barata; "outro" e null são respostas comuns.
 */

import type { RotuloResposta } from './classificador';

export type { RotuloResposta };

export interface RespostaGuardada {
  id: string;
  telefoneE164: string;
  razaoSocial: string;
  texto: string;
  tipoMensagem: string;
  /** Campanha ligada ao Envio casado, quando houve casamento. */
  nomeCampanha: string | null;
  classificacao: RotuloResposta | null;
  custoIaUsd: number | null;
  recebidaEm: string;
  /** Quando a resposta foi marcada como lida; nulo enquanto nova. */
  lidaEm: string | null;
  /** Nome da Campanha ligada à resposta, quando houver. */
  campanha: string | null;
  /** Nome do Modelo enviado, quando o Envio casado ainda existe. */
  mensagem: string | null;
  /** Texto do 1º Balão (legenda) do Modelo enviado. */
  mensagemEnviada: string | null;
  /** Horário em que o Envio saiu; nulo se ainda não saiu ou sem Envio. */
  enviadaEm: string | null;
  /** Telefone está em "não aceitou contato" da Conta. */
  bloqueada: boolean;
}

/** Aviso visível de uma pausa automática da Campanha (erros 131048/131049). */
export interface AvisoPausaCampanha {
  campanhaId: string;
  nomeCampanha: string;
  aviso: string;
  codigoErro: number | null;
  pausaEm: string | null;
}
