import { somarDias } from '../aquecimento/trajetoria';
import { diaEmBrasilia } from '../protecoes/relatorio-diario';

/** Brasília não tem horário de verão desde 2019: o dia local é sempre UTC-3. */
export const FUSO_BRASILIA = '-03:00';

export function inicioDoDiaEmBrasilia(dia: string): string {
  return `${dia}T00:00:00${FUSO_BRASILIA}`;
}

export function hojeEmBrasilia(agora: Date = new Date()): string {
  return diaEmBrasilia(agora) ?? agora.toISOString().slice(0, 10);
}

export interface JanelaEmBrasilia {
  /** Dia de hoje em Brasília (`AAAA-MM-DD`). */
  hoje: string;
  /** Início do primeiro dia da janela (inclusivo). */
  inicio: string;
  /** Início do dia seguinte ao último dia da janela (exclusivo). */
  fim: string;
}

/**
 * Janela de `dias` dias corridos em Brasília terminando hoje (inclusive).
 * `dias = 1` é só hoje; `dias = 7` inclui hoje e os seis dias anteriores.
 */
export function janelaDeDiasEmBrasilia(agora: Date, dias: number): JanelaEmBrasilia {
  const quantidade = Math.max(Math.floor(dias), 1);
  const hoje = hojeEmBrasilia(agora);
  return {
    hoje,
    inicio: inicioDoDiaEmBrasilia(somarDias(hoje, -(quantidade - 1))),
    fim: inicioDoDiaEmBrasilia(somarDias(hoje, 1)),
  };
}
