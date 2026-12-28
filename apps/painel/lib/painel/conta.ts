import 'server-only';

import { createAdminClient } from '@/lib/supabase/server-admin';

// Nome visível da Conta na casca (cartão lateral e topo). Leitura de servidor
// pelo cliente administrativo, como o resto das consultas de Conta.
export async function obterNomeDaConta(contaId: string): Promise<string> {
  try {
    const { data, error } = await createAdminClient()
      .from('contas')
      .select('nome')
      .eq('id', contaId)
      .maybeSingle();
    if (error || !data) return 'Conta';
    return (data as { nome: string }).nome;
  } catch {
    return 'Conta';
  }
}
