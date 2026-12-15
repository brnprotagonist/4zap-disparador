import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { abasVisiveis } from '@/lib/abas';
import { contaTemRecursoOuNao, MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import type { Recurso } from '@/lib/conta/recursos';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import { createSupabaseServerClient, getUsuarioAtual } from '@/lib/supabase/server';

async function sair() {
  'use server';
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}

export default async function LayoutPainel({ children }: { children: ReactNode }) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }

  const conta = await obterContaIdDoUsuario(usuario.id);
  if (conta.situacao === 'bloqueada') {
    return (
      <>
        <nav className="abas" aria-label="Conta bloqueada">
          <form action={sair}>
            <button type="submit">Sair</button>
          </form>
        </nav>
        <main>
          <p>{MENSAGEM_CONTA_BLOQUEADA}</p>
        </main>
      </>
    );
  }

  const recursos: Recurso[] = [];
  if (conta.situacao === 'ok' && (await contaTemRecursoOuNao(conta.contaId, 'busca_cnpj'))) {
    recursos.push('busca_cnpj');
  }

  return (
    <>
      <nav className="abas" aria-label="Abas do painel">
        {abasVisiveis(recursos).map((aba) => (
          <a key={aba.href} href={aba.href}>
            {aba.rotulo}
          </a>
        ))}
        <form action={sair}>
          <button type="submit">Sair</button>
        </form>
      </nav>
      <main>{children}</main>
    </>
  );
}
