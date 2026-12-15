import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { importarCsv, obterContaIdDoUsuario } from '@/lib/listas/servidor';

export const runtime = 'nodejs';

/**
 * POST /api/listas/importar — analisa a planilha no servidor (E.164, só
 * celular) e grava as linhas aceitas numa Lista nova da Conta do usuário.
 * O relatório completo (aceitas + recusadas com motivo) volta na resposta.
 */
export async function POST(request: Request) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erro: 'Faça login para importar a planilha.' }, { status: 401 });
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
  const nomeLista = typeof bruto.nomeLista === 'string' ? bruto.nomeLista.trim() : '';
  if (nomeLista.length === 0) {
    return NextResponse.json({ erro: 'Dê um nome para a lista.' }, { status: 400 });
  }
  const textoCsv = typeof bruto.textoCsv === 'string' ? bruto.textoCsv : '';
  if (textoCsv.trim().length === 0) {
    return NextResponse.json({ erro: 'Envie o texto da planilha CSV.' }, { status: 400 });
  }

  try {
    const resultado = await importarCsv(contaId, nomeLista, textoCsv);
    return NextResponse.json(resultado, { status: 201 });
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : 'Não foi possível importar a planilha.';
    return NextResponse.json({ erro: mensagem }, { status: 502 });
  }
}
