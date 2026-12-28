import { redirect } from 'next/navigation';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import { obterNomeDaConta } from '@/lib/painel/conta';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { PainelModelos } from './painel-modelos';

export const dynamic = 'force-dynamic';

export default async function PaginaModelos() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }
  const conta = await obterContaIdDoUsuario(usuario.id);
  const contaNome = conta.situacao === 'ok' ? await obterNomeDaConta(conta.contaId) : 'Conta';
  return <PainelModelos contaNome={contaNome} />;
}
