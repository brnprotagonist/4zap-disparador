import 'server-only';

import { createAdminClient } from '@/lib/supabase/server-admin';

import type { Recurso } from './recursos';

export type { Recurso };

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

export const MENSAGEM_CONTA_BLOQUEADA = 'Esta conta está bloqueada. Fale com o suporte.';

export type SituacaoConta =
  | { situacao: 'ok'; contaId: string }
  | { situacao: 'sem_conta' }
  | { situacao: 'bloqueada' };

// Une o vínculo do usuário com o bloqueio da Conta. Quem resolve o contaId
// (cada módulo tem a sua consulta) passa o resultado aqui; falha ao ler o
// bloqueio conta como bloqueada, nunca como liberada.
export async function situacaoDaConta(contaId: string | null): Promise<SituacaoConta> {
  if (contaId === null) return { situacao: 'sem_conta' };
  try {
    return (await contaEstaBloqueada(contaId))
      ? { situacao: 'bloqueada' }
      : { situacao: 'ok', contaId };
  } catch {
    return { situacao: 'bloqueada' };
  }
}

// Para quem só precisa de sim ou não (aba, rota, página): falha de leitura é "não".
export async function contaTemRecursoOuNao(contaId: string, recurso: Recurso): Promise<boolean> {
  try {
    return await contaTemRecurso(contaId, recurso);
  } catch {
    return false;
  }
}
