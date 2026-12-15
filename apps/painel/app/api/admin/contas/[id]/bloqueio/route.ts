import { NextResponse } from 'next/server';
import { definirBloqueio } from '@/lib/admin/servidor';
import { idDeContaValido, lerCorpo, recusarSeNaoAdmin, respostaDeFalha } from '../../../autorizar';

export const runtime = 'nodejs';

/** POST /api/admin/contas/[id]/bloqueio — corpo { bloquear: boolean }. Só admin da plataforma. */
export async function POST(request: Request, contexto: { params: Promise<{ id: string }> }) {
  const recusa = await recusarSeNaoAdmin();
  if (recusa) return recusa;

  const { id } = await contexto.params;
  const corpo = await lerCorpo(request);
  if (!idDeContaValido(id) || corpo === null || typeof corpo.bloquear !== 'boolean') {
    return NextResponse.json(
      { erro: 'Corpo inválido: informe { "bloquear": true } ou { "bloquear": false }.' },
      { status: 400 },
    );
  }

  try {
    await definirBloqueio(id, corpo.bloquear);
    return NextResponse.json({ ok: true, bloqueada: corpo.bloquear });
  } catch (erro) {
    return respostaDeFalha(erro, 'alterar o bloqueio da Conta');
  }
}
