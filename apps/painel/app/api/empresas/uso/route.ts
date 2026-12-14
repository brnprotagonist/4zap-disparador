import { NextResponse } from 'next/server';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { obterClienteCnpja, obterContaIdDoUsuario } from '@/lib/empresas/servidor';

export const runtime = 'nodejs';

/** GET /api/empresas/uso — uso estimado do CNPJá nesta sessão e limites do plano. */
export async function GET() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erro: 'Faça login para ver o uso.' }, { status: 401 });
  }
  const contaId = await obterContaIdDoUsuario(usuario.id);
  if (!contaId) {
    return NextResponse.json({ erro: 'Usuário sem Conta vinculada.' }, { status: 403 });
  }
  return NextResponse.json({ uso: obterClienteCnpja().lerUso() });
}
