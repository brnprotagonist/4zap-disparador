import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ABAS } from '@/lib/abas';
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

  return (
    <>
      <nav className="abas" aria-label="Abas do painel">
        {ABAS.map((aba) => (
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
