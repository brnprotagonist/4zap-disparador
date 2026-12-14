import { NextResponse } from 'next/server';
import { getUsuarioAtual } from '@/lib/supabase/server';
import {
  adicionarNaoAceitouContato,
  listarNaoAceitouContato,
  obterContaIdDoUsuario,
} from '@/lib/listas/servidor';

export const runtime = 'nodejs';

/** GET /api/listas/nao-aceitou — quem está em "não aceitou contato" na Conta. */
export async function GET() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json(
      { erro: 'Faça login para ver "não aceitou contato".' },
      { status: 401 },
    );
  }
  const contaId = await obterContaIdDoUsuario(usuario.id);
  if (!contaId) {
    return NextResponse.json({ erro: 'Usuário sem Conta vinculada.' }, { status: 403 });
  }
  try {
    const naoAceitou = await listarNaoAceitouContato(contaId);
    return NextResponse.json({ naoAceitou });
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Não foi possível listar "não aceitou contato".';
    return NextResponse.json({ erro: mensagem }, { status: 502 });
  }
}

/**
 * POST /api/listas/nao-aceitou — põe um celular em "não aceitou contato".
 * Entrada silenciosa: nenhuma mensagem é enviada para a pessoa.
 */
export async function POST(request: Request) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json(
      { erro: 'Faça login para adicionar a "não aceitou contato".' },
      { status: 401 },
    );
  }
  const contaId = await obterContaIdDoUsuario(usuario.id);
  if (!contaId) {
    return NextResponse.json({ erro: 'Usuário sem Conta vinculada.' }, { status: 403 });
  }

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
  const telefone = typeof bruto.telefone === 'string' ? bruto.telefone : '';
  const motivo = typeof bruto.motivo === 'string' ? bruto.motivo : '';

  try {
    const adicionado = await adicionarNaoAceitouContato(contaId, telefone, motivo);
    return NextResponse.json(adicionado, { status: 201 });
  } catch (erro) {
    const mensagem =
      erro instanceof Error ? erro.message : 'Não foi possível adicionar a "não aceitou contato".';
    return NextResponse.json({ erro: mensagem }, { status: 400 });
  }
}
