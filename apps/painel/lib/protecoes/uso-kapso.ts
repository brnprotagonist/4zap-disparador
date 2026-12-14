/**
 * Contador da Kapso no mês: plano grátis de 2.000 mensagens (enviadas +
 * recebidas). Avisar antes de passar do limite: a partir de 80% o painel
 * mostra aviso; em 100% a confirmação de nova Campanha é bloqueada.
 */

export const LIMITE_KAPSO_MES = 2000;
/** Fração do limite a partir da qual o aviso aparece (80%). */
export const FRACAO_AVISO_KAPSO = 0.8;

export type NivelUsoKapso = 'ok' | 'aviso' | 'bloqueado';

export interface AvaliacaoUsoKapso {
  mensagensFaturaveis: number;
  limite: number;
  /** Percentual do limite já usado (pode passar de 100). */
  percentual: number;
  nivel: NivelUsoKapso;
  /** Falso quando o mês estourou: nova confirmação é bloqueada. */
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

  let nivel: NivelUsoKapso;
  let mensagem: string;
  if (mensagensFaturaveis >= limite) {
    nivel = 'bloqueado';
    mensagem =
      `Uso da Kapso no mês: ${mensagensFaturaveis} de ${limite} mensagens. ` +
      'O limite do plano grátis foi atingido: novas campanhas não podem ser confirmadas.';
  } else if (percentual >= FRACAO_AVISO_KAPSO * 100) {
    nivel = 'aviso';
    mensagem =
      `Uso da Kapso no mês: ${mensagensFaturaveis} de ${limite} mensagens ` +
      `(${Math.round(percentual)}%). Atenção: perto do limite do plano grátis.`;
  } else {
    nivel = 'ok';
    mensagem = `Uso da Kapso no mês: ${mensagensFaturaveis} de ${limite} mensagens.`;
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

/** Erro para barrar a confirmação, ou `null` quando pode confirmar. */
export function erroBloqueioUsoKapso(avaliacao: AvaliacaoUsoKapso): string | null {
  return avaliacao.podeConfirmar ? null : avaliacao.mensagem;
}

/** Janela do mês corrente em UTC (`YYYY-MM-01` até o próximo mês). */
export function janelaMesAtual(agora: Date = new Date()): { inicio: string; fim: string } {
  const mes = String(agora.getUTCMonth() + 1).padStart(2, '0');
  const inicio = `${agora.getUTCFullYear()}-${mes}-01`;
  const proximo = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() + 1, 1));
  const fim = `${proximo.getUTCFullYear()}-${String(proximo.getUTCMonth() + 1).padStart(2, '0')}-01`;
  return { inicio, fim };
}
