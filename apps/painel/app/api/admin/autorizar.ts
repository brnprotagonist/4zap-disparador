import { NextResponse } from 'next/server';
import { ehAdminPlataforma } from '@/lib/admin/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';

/**
 * Toda rota /api/admin/** chama isto a cada requisição (nada de cache de
 * admin): 401 sem usuário, 404 para quem não é admin, null para admin.
 * Falha ao conferir o admin também vira 404, nunca libera.
 */
export async function recusarSeNaoAdmin(): Promise<NextResponse | null> {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erro: 'Faça login.' }, { status: 401 });
  }
  let admin: boolean;
  try {
    admin = await ehAdminPlataforma(usuario.id);
  } catch {
    admin = false;
  }
  if (!admin) {
    return NextResponse.json({ erro: 'Não encontrado.' }, { status: 404 });
  }
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function idDeContaValido(id: string): boolean {
  return UUID.test(id);
}

export async function lerCorpo(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const corpo: unknown = await request.json();
    return typeof corpo === 'object' && corpo !== null && !Array.isArray(corpo)
      ? (corpo as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function respostaDeFalha(erro: unknown, acao: string): NextResponse {
  const mensagem = erro instanceof Error ? erro.message : `Não foi possível ${acao}.`;
  return NextResponse.json(
    { erro: mensagem },
    { status: /não encontrada/.test(mensagem) ? 404 : 500 },
  );
}
