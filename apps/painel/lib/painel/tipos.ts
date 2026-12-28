export type EstadoEnvio = 'enviando' | 'parado' | 'pausado';
export type Pendencia =
  | { tipo: 'envio_incerto'; envioId: string; empresa: string; campanha: string; em: string }
  | {
      tipo: 'campanha_pausada';
      campanhaId: string;
      campanha: string;
      motivo: string;
      /** Preenchido só quando o painel pausou a Campanha sozinho; retomar pede confirmação. */
      avisoPausa: string | null;
      enviadas: number;
      total: number;
    }
  | { tipo: 'resposta_nova'; respostaId: string; empresa: string; texto: string; em: string };
export interface ResumoPainel {
  estado: EstadoEnvio;
  enviadasHoje: number;
  limiteHoje: number | null;
  respostasNovas: number;
  pendencias: Pendencia[];
}
