import { NextResponse } from 'next/server';
import { obterContaIdDoUsuario } from '@/lib/listas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';

export async function contextoAutenticado(): Promise<{ contaId: string } | { erro: NextResponse }> {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return {
      erro: NextResponse.json({ erros: ['Faça login para ver o Número.'] }, { status: 401 }),
    };
  }
  const contaId = await obterContaIdDoUsuario(usuario.id);
  if (!contaId) {
    return {
      erro: NextResponse.json({ erros: ['Usuário sem conta vinculada.'] }, { status: 403 }),
    };
  }
  return { contaId };
}
