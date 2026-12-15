import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { obterContaIdDoUsuario, salvarListaLimpa } from '@/lib/listas/servidor';

export const runtime = 'nodejs';

/**
 * POST /api/listas/salvar-lista-limpa — salva a lista limpa (recalculada
 * no servidor, nunca confia nas contagens do navegador) como lista nova.
 */
export async function POST(request: Request) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erro: 'Faça login para salvar a lista limpa.' }, { status: 401 });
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
    corpo = (await request.json()) as unknown;
  } catch {
    return NextResponse.json({ erro: 'Corpo inválido.' }, { status: 400 });
  }
  const bruto = (typeof corpo === 'object' && corpo !== null ? corpo : {}) as Record<
    string,
    unknown
  >;
  const listaId = typeof bruto.listaId === 'string' ? bruto.listaId.trim() : '';
  const nomeLista = typeof bruto.nomeLista === 'string' ? bruto.nomeLista.trim() : '';
  if (listaId.length === 0 || nomeLista.length === 0) {
    return NextResponse.json({ erro: 'Informe a lista e o nome da lista limpa.' }, { status: 400 });
  }

  try {
    const resultado = await salvarListaLimpa(contaId, listaId, nomeLista);
    return NextResponse.json(resultado, { status: 201 });
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Não foi possível salvar a lista limpa.';
    return NextResponse.json({ erro: mensagem }, { status: 400 });
  }
}
