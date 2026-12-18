import { NextResponse } from 'next/server';
import { definirRecurso } from '@/lib/admin/servidor';
import { idDeContaValido, lerCorpo, recusarSeNaoAdmin, respostaDeFalha } from '../../../autorizar';

export const runtime = 'nodejs';

/** POST /api/admin/contas/[id]/recursos — corpo { recurso: 'busca_cnpj', ativo: boolean }. Só admin da plataforma. */
export async function POST(request: Request, contexto: { params: Promise<{ id: string }> }) {
  const recusa = await recusarSeNaoAdmin();
  if (recusa) return recusa;

  const { id } = await contexto.params;
  const corpo = await lerCorpo(request);
  if (
    !idDeContaValido(id) ||
    corpo === null ||
    corpo.recurso !== 'busca_cnpj' ||
    typeof corpo.ativo !== 'boolean'
  ) {
    return NextResponse.json(
      { erro: 'Corpo inválido: informe { "recurso": "busca_cnpj", "ativo": true ou false }.' },
      { status: 400 },
    );
  }

  try {
    await definirRecurso(id, corpo.recurso, corpo.ativo);
    return NextResponse.json({ ok: true, recurso: corpo.recurso, ativo: corpo.ativo });
  } catch (erro) {
    return respostaDeFalha(erro, 'alterar o recurso da Conta');
  }
}
