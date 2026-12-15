import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { obterContaIdDoUsuario, previaListaLimpa } from '@/lib/listas/servidor';

export const runtime = 'nodejs';

/**
 * POST /api/listas/lista-limpa — prévia da lista limpa de uma Lista da
 * Conta: quem fica e quantos saíram por cada regra.
 */
export async function POST(request: Request) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erro: 'Faça login para ver a lista limpa.' }, { status: 401 });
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
  if (listaId.length === 0) {
    return NextResponse.json({ erro: 'Informe a lista.' }, { status: 400 });
  }

  try {
    const previa = await previaListaLimpa(contaId, listaId);
    return NextResponse.json(previa);
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Não foi possível montar a lista limpa.';
    return NextResponse.json({ erro: mensagem }, { status: 502 });
  }
}
