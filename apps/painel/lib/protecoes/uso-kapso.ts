/**
 * Contador da Kapso: plano grátis de 2.000 mensagens por mês (enviadas +
 * recebidas). Avisa a partir de 80% e, em 100%, a confirmação de nova
 * Campanha é bloqueada.
 */

import { LIMITE_KAPSO_MES } from '../campanhas/custo';

export const FRACAO_AVISO_KAPSO = 0.8;

export type NivelUsoKapso = 'ok' | 'aviso' | 'bloqueado';

export interface AvaliacaoUsoKapso {
  mensagensFaturaveis: number;
  limite: number;
  percentual: number;
  nivel: NivelUsoKapso;
  podeConfirmar: boolean;
  mensagem: string;
}

export function avaliarUsoKapsoMes(entrada: {
  mensagensFaturaveis: number;
  limite?: number;
}): AvaliacaoUsoKapso {
  const limite = entrada.limite ?? LIMITE_KAPSO_MES;
  const mensagensFaturaveis = Math.max(Math.floor(entrada.mensagensFaturaveis) || 0, 0);
  const percentual = limite > 0 ? (mensagensFaturaveis / limite) * 100 : 0;
  const base = `Uso da Kapso no mês: ${mensagensFaturaveis} de ${limite} mensagens`;

  let nivel: NivelUsoKapso;
  let mensagem: string;
  if (mensagensFaturaveis >= limite) {
    nivel = 'bloqueado';
    mensagem = `${base}. O limite do plano grátis foi atingido: novas campanhas não podem ser confirmadas.`;
  } else if (percentual >= FRACAO_AVISO_KAPSO * 100) {
    nivel = 'aviso';
    mensagem = `${base} (${Math.round(percentual)}%). Atenção: perto do limite do plano grátis.`;
  } else {
    nivel = 'ok';
    mensagem = `${base}.`;
  }

  return {
    mensagensFaturaveis,
    limite,
    percentual,
    nivel,
    podeConfirmar: nivel !== 'bloqueado',
    mensagem,
  };
}

/** Janela do mês corrente em UTC, do dia 1 ao dia 1 do mês seguinte. */
export function janelaMesAtual(agora: Date = new Date()): { inicio: string; fim: string } {
  const formatar = (data: Date) =>
    `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, '0')}-01`;
  return {
    inicio: formatar(agora),
    fim: formatar(new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() + 1, 1))),
  };
}
