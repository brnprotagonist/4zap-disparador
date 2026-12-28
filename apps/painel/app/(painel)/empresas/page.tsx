import { notFound, redirect } from 'next/navigation';
import { contaTemRecursoOuNao } from '@/lib/conta/acesso';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function PaginaEmpresas() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }
  // A busca de CNPJ continua condicionada à Conta ter o recurso busca_cnpj.
  const conta = await obterContaIdDoUsuario(usuario.id);
  if (conta.situacao !== 'ok' || !(await contaTemRecursoOuNao(conta.contaId, 'busca_cnpj'))) {
    notFound();
  }

  redirect('/listas?buscar=1');
}
