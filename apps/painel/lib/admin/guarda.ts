import { notFound, redirect } from 'next/navigation';
import { ehAdminPlataforma } from '@/lib/admin/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';

/**
 * Guarda da página /admin (e do layout dela): sem login vai para /login, e
 * quem não é admin da plataforma recebe notFound() (404, não 403), para a
 * tela não existir para ninguém mais. Falha ao conferir o admin nunca libera.
 * Devolve o id do admin.
 */
export async function exigirAdminOuNotFound(): Promise<string> {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }
  let admin: boolean;
  try {
    admin = await ehAdminPlataforma(usuario.id);
  } catch {
    admin = false;
  }
  if (!admin) {
    notFound();
  }
  return usuario.id;
}
