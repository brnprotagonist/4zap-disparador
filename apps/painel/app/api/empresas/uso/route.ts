import { NextResponse } from 'next/server';
import { contaTemRecursoOuNao, MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { obterClienteCnpja, obterContaIdDoUsuario } from '@/lib/empresas/servidor';

export const runtime = 'nodejs';

/** GET /api/empresas/uso — uso estimado do CNPJá nesta sessão e limites do plano. */
export async function GET() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erro: 'Faça login para ver o uso.' }, { status: 401 });
  }
  const conta = await obterContaIdDoUsuario(usuario.id);
  if (conta.situacao !== 'ok') {
    return NextResponse.json(
      {
        erro:
          conta.situacao === 'bloqueada'
            ? MENSAGEM_CONTA_BLOQUEADA
            : 'Usuário sem Conta vinculada.',
      },
      { status: 403 },
    );
  }
  const contaId = conta.contaId;
  if (!(await contaTemRecursoOuNao(contaId, 'busca_cnpj'))) {
    return NextResponse.json({ erro: 'Não encontrado.' }, { status: 404 });
  }
  return NextResponse.json({ uso: obterClienteCnpja().lerUso() });
}
