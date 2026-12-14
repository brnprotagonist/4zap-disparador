import { NextResponse } from 'next/server';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { listarListasDaConta, obterContaIdDoUsuario } from '@/lib/listas/servidor';

export const runtime = 'nodejs';

/** GET /api/listas — listas da Conta do usuário logado (nunca de outra Conta). */
export async function GET() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erro: 'Faça login para ver as listas.' }, { status: 401 });
  }
  const contaId = await obterContaIdDoUsuario(usuario.id);
  if (!contaId) {
    return NextResponse.json({ erro: 'Usuário sem Conta vinculada.' }, { status: 403 });
  }
  try {
    const listas = await listarListasDaConta(contaId);
    return NextResponse.json({ listas });
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : 'Não foi possível listar as listas.';
    return NextResponse.json({ erro: mensagem }, { status: 502 });
  }
}
