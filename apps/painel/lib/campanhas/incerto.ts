import 'server-only';

import { createAdminClient } from '@/lib/supabase/server-admin';

/**
 * Resolução manual de um Envio `incerto`: a pessoa confere na conta da Meta
 * e marca se a mensagem saiu ou não. Nenhum dos dois reenvia nada.
 */
export type ResultadoIncerto = 'saiu' | 'nao_saiu';

const STATUS_DESTINO: Readonly<Record<ResultadoIncerto, 'enviada' | 'falhou'>> = {
  saiu: 'enviada',
  nao_saiu: 'falhou',
};

/** Lê `{ resultado }` do corpo do pedido; null se for inválido. */
export function lerResultadoIncerto(corpo: unknown): ResultadoIncerto | null {
  if (typeof corpo !== 'object' || corpo === null) return null;
  const { resultado } = corpo as Record<string, unknown>;
  return resultado === 'saiu' || resultado === 'nao_saiu' ? resultado : null;
}

/**
 * Muda o Envio de `incerto` para `enviada` ("saiu") ou `falhou` ("não saiu").
 * O cliente administrativo ignora o RLS, então toda consulta filtra conta_id e
 * só vale a partir de `incerto`. Sem linha alterada (outra Conta, outro status,
 * id inexistente ou linha mudada no meio) devolve `{ ok: false }`: conflito.
 *
 * "Saiu" grava também `enviado_em` com o `atualizado_em` que a linha tinha
 * antes (a hora da tentativa, o mais perto da saída real), para o teto diário,
 * as 24h e os 90 dias não andarem para a hora da resolução. O UPDATE só vale se
 * `atualizado_em` ainda for o lido. "Não saiu" não mexe em `enviado_em`.
 */
export async function resolverIncerto(
  contaId: string,
  envioId: string,
  resultado: ResultadoIncerto,
  supabase: ReturnType<typeof createAdminClient> = createAdminClient(),
): Promise<{ ok: boolean }> {
  const { data: linha, error: erroLeitura } = await supabase
    .from('envios')
    .select('atualizado_em')
    .eq('id', envioId)
    .eq('conta_id', contaId)
    .eq('status', 'incerto')
    .maybeSingle();
  if (erroLeitura) throw new Error(erroLeitura.message);
  if (!linha) return { ok: false };
  const lido = (linha as { atualizado_em: string }).atualizado_em;

  const valores: Record<string, string> = {
    status: STATUS_DESTINO[resultado],
    atualizado_em: new Date().toISOString(),
  };
  if (resultado === 'saiu') valores.enviado_em = lido;
  const { data, error } = await supabase
    .from('envios')
    .update(valores)
    .eq('id', envioId)
    .eq('conta_id', contaId)
    .eq('status', 'incerto')
    .eq('atualizado_em', lido)
    .select('id');
  if (error) throw new Error(error.message);
  return { ok: (data ?? []).length > 0 };
}
