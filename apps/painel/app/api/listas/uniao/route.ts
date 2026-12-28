import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { criarListaUniao, obterContaIdDoUsuario } from '@/lib/listas/servidor';

export const runtime = 'nodejs';

/**
 * POST /api/listas/uniao — cria uma Lista nova com as Empresas distintas
 * das Listas escolhidas (todas da Conta do usuário logado).
 */
export async function POST(request: Request) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erro: 'Faça login para criar a lista.' }, { status: 401 });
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

  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erros: ['Corpo do pedido inválido.'] }, { status: 422 });
  }
  const bruto =
    typeof corpo === 'object' && corpo !== null ? (corpo as Record<string, unknown>) : {};
  const nome = typeof bruto.nome === 'string' ? bruto.nome : '';
  const listaIdsBruto = Array.isArray(bruto.listaIds) ? bruto.listaIds : [];
  const listaIds = listaIdsBruto.filter((id): id is string => typeof id === 'string');

  try {
    const lista = await criarListaUniao(contaId, nome, listaIds);
    return NextResponse.json({ lista }, { status: 201 });
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : 'Não foi possível criar a lista.';
    return NextResponse.json({ erros: [mensagem] }, { status: 422 });
  }
}
