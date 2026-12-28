import { redirect } from 'next/navigation';
import { contaTemRecursoOuNao } from '@/lib/conta/acesso';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import { deveAbrirBuscaInicial } from '@/lib/listas/operacoes';
import { getUsuarioAtual } from '@/lib/supabase/server';
import PainelOperacoes from './painel-operacoes';

export const dynamic = 'force-dynamic';

export default async function PaginaListas({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }

  const conta = await obterContaIdDoUsuario(usuario.id);
  const podeBuscar =
    conta.situacao === 'ok' && (await contaTemRecursoOuNao(conta.contaId, 'busca_cnpj'));

  const parametros = await searchParams;
  const abrirBuscaInicial = deveAbrirBuscaInicial(podeBuscar, parametros.buscar);

  return <PainelOperacoes podeBuscar={podeBuscar} abrirBuscaInicial={abrirBuscaInicial} />;
}
