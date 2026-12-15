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
 * O cliente administrativo ignora o RLS, então o UPDATE filtra conta_id e só
 * vale a partir de `incerto`. Sem linha alterada (outra Conta, outro status
 * ou id inexistente) devolve `{ ok: false }`: conflito.
 */
export async function resolverIncerto(
  contaId: string,
  envioId: string,
  resultado: ResultadoIncerto,
  supabase: ReturnType<typeof createAdminClient> = createAdminClient(),
): Promise<{ ok: boolean }> {
  const { data, error } = await supabase
    .from('envios')
    .update({ status: STATUS_DESTINO[resultado], atualizado_em: new Date().toISOString() })
    .eq('id', envioId)
    .eq('conta_id', contaId)
    .eq('status', 'incerto')
    .select('id');
  if (error) throw new Error(error.message);
  return { ok: (data ?? []).length > 0 };
}
