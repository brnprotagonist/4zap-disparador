import { redirect } from 'next/navigation';
import { abaInicial } from '@/lib/abas';
import { contaTemRecursoOuNao } from '@/lib/conta/acesso';
import type { Recurso } from '@/lib/conta/recursos';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// A aba inicial depende dos recursos da Conta: Empresas só com busca_cnpj.
export default async function PaginaInicial() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }
  const conta = await obterContaIdDoUsuario(usuario.id);
  const recursos: Recurso[] = [];
  if (conta.situacao === 'ok' && (await contaTemRecursoOuNao(conta.contaId, 'busca_cnpj'))) {
    recursos.push('busca_cnpj');
  }
  redirect(abaInicial(recursos));
}
