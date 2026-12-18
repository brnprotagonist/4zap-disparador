import { notFound, redirect } from 'next/navigation';
import { contaTemRecursoOuNao } from '@/lib/conta/acesso';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';
import FormularioEmpresas from './formulario-empresas';

export const dynamic = 'force-dynamic';

export default async function PaginaEmpresas() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }
  // A aba Empresas só existe para Contas com a "Busca de CNPJ (IA)" ligada.
  const conta = await obterContaIdDoUsuario(usuario.id);
  if (conta.situacao !== 'ok' || !(await contaTemRecursoOuNao(conta.contaId, 'busca_cnpj'))) {
    notFound();
  }

  return (
    <>
      <h1>Empresas</h1>
      <p>Busca de empresas: descreva o público numa frase, confira os filtros e busque no CNPJá.</p>
      <FormularioEmpresas />
    </>
  );
}
