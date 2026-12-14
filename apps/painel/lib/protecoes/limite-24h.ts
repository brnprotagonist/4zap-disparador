/**
 * Limite da Meta para negócio não verificado: no máximo 250 empresas
 * diferentes (telefones distintos) por 24 horas corridas por Número,
 * somando todas as Campanhas. A trava principal é o SQL da migração
 * 0008 (`claim_envios_vencidos`); esta é a segunda trava, no TypeScript,
 * que corta o lote já reivindicado pelo restante do dia.
 */

export const LIMITE_META_24H = 250;

export interface ResultadoLimite24h<T> {
  /** Envios que podem sair: telefone já contado ou dentro do restante. */
  aceitos: T[];
  /** Envios adiados para a próxima rodada (voltam para a fila). */
  adiados: T[];
  /** Telefones distintos já enviados nas últimas 24h. */
  distintosJa: number;
  /** Telefones novos aceitos neste lote. */
  distintosNovos: number;
  /** Vagas de empresas novas antes do lote. */
  restanteAntes: number;
}

/** Quantas empresas diferentes ainda podem receber nas últimas 24h. */
export function calcularRestante24h(
  telefonesJaEnviados: readonly string[],
  limite: number = LIMITE_META_24H,
): number {
  const distintos = new Set(telefonesJaEnviados.map((t) => t.trim()).filter(Boolean));
  return Math.max(limite - distintos.size, 0);
}

/**
 * Corta o lote pelo restante de 24h: telefone já enviado nas últimas 24h
 * ou repetido dentro do lote não consome vaga nova; cada telefone novo
 * consome uma. O que passa do restante volta para a fila na próxima rodada.
 */
export function limitarLote24h<T extends { telefoneE164: string }>(
  envios: readonly T[],
  entrada: {
    telefonesJaEnviados?: readonly string[];
    limite?: number;
  } = {},
): ResultadoLimite24h<T> {
  const limite = entrada.limite ?? LIMITE_META_24H;
  const ja = new Set(
    (entrada.telefonesJaEnviados ?? []).map((t) => t.trim()).filter(Boolean),
  );
  const restanteAntes = Math.max(limite - ja.size, 0);
  const novosAceitos = new Set<string>();
  const aceitos: T[] = [];
  const adiados: T[] = [];

  for (const envio of envios) {
    const telefone = envio.telefoneE164.trim();
    if (ja.has(telefone) || novosAceitos.has(telefone)) {
      aceitos.push(envio);
    } else if (novosAceitos.size < restanteAntes) {
      novosAceitos.add(telefone);
      aceitos.push(envio);
    } else {
      adiados.push(envio);
    }
  }

  return {
    aceitos,
    adiados,
    distintosJa: ja.size,
    distintosNovos: novosAceitos.size,
    restanteAntes,
  };
}
