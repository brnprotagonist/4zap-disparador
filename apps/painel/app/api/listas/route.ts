import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { listarListasDaConta, obterContaIdDoUsuario } from '@/lib/listas/servidor';

export const runtime = 'nodejs';

/** GET /api/listas — listas da Conta do usuário logado (nunca de outra Conta). */
export async function GET() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erro: 'Faça login para ver as listas.' }, { status: 401 });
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
  try {
    const listas = await listarListasDaConta(contaId);
    return NextResponse.json({ listas });
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : 'Não foi possível listar as listas.';
    return NextResponse.json({ erro: mensagem }, { status: 502 });
  }
}
