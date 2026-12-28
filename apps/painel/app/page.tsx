import { redirect } from 'next/navigation';
import { abaInicial } from '@/lib/abas';
import { getUsuarioAtual } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// A aba inicial é Hoje. O login também cai aqui.
export default async function PaginaInicial() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }
  redirect(abaInicial());
}
