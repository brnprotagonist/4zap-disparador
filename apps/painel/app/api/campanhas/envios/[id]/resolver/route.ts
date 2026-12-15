import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { lerResultadoIncerto, resolverIncerto } from '@/lib/campanhas/incerto';
import { obterContaIdDoUsuario } from '@/lib/listas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';

export const runtime = 'nodejs';

/** POST /api/campanhas/envios/[id]/resolver — marca um envio incerto como "saiu" ou "nao_saiu". */
export async function POST(request: Request, contexto: { params: Promise<{ id: string }> }) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erros: ['Faça login para usar as campanhas.'] }, { status: 401 });
  }
  const conta = await obterContaIdDoUsuario(usuario.id);
  if (conta.situacao !== 'ok') {
    return NextResponse.json(
      {
        erros: [
          conta.situacao === 'bloqueada'
            ? MENSAGEM_CONTA_BLOQUEADA
            : 'Usuário sem conta vinculada.',
        ],
      },
      { status: 403 },
    );
  }
  const contaId = conta.contaId;

  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    corpo = null;
  }
  const resultado = lerResultadoIncerto(corpo);
  if (resultado === null) {
    return NextResponse.json(
      { erros: ['Corpo inválido: informe resultado "saiu" ou "nao_saiu".'] },
      { status: 422 },
    );
  }

  const { id } = await contexto.params;
  try {
    const { ok } = await resolverIncerto(contaId, id, resultado);
    if (!ok) {
      return NextResponse.json(
        { erros: ['Este envio não está mais incerto ou não foi encontrado.'] },
        { status: 409 },
      );
    }
    return NextResponse.json({ status: resultado === 'saiu' ? 'enviada' : 'falhou' });
  } catch (causa) {
    const mensagem = causa instanceof Error ? causa.message : 'Não foi possível resolver o envio.';
    return NextResponse.json({ erros: [mensagem] }, { status: 500 });
  }
}
