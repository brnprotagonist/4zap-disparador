import 'server-only';

import { createAdminClient } from '@/lib/supabase/server-admin';

export type Recurso = 'busca_cnpj';

// Falha de leitura nunca vira "liberado": quem chama recebe a exceção e deve
// tratar como bloqueio (e como recurso ausente).
export async function contaEstaBloqueada(contaId: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from('contas')
    .select('bloqueada')
    .eq('id', contaId)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler o bloqueio da Conta: ${error.message}`);
  if (!data) throw new Error('Falha ao ler o bloqueio da Conta: Conta não encontrada.');
  return (data as { bloqueada: boolean }).bloqueada;
}

export async function contaTemRecurso(contaId: string, recurso: Recurso): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from('conta_recursos')
    .select('recurso')
    .eq('conta_id', contaId)
    .eq('recurso', recurso)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler o recurso ${recurso} da Conta: ${error.message}`);
  return data !== null;
}
