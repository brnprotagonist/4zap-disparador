import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { mudarStatusCampanha, type AcaoCampanha } from '@/lib/campanhas/servidor';
import { obterContaIdDoUsuario } from '@/lib/listas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';

export const runtime = 'nodejs';

async function contextoAutenticado() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return {
      erro: NextResponse.json({ erros: ['Faça login para usar as campanhas.'] }, { status: 401 }),
    };
  }
  const conta = await obterContaIdDoUsuario(usuario.id);
  if (conta.situacao !== 'ok') {
    return {
      erro: NextResponse.json(
        {
          erros: [
            conta.situacao === 'bloqueada'
              ? MENSAGEM_CONTA_BLOQUEADA
              : 'Usuário sem conta vinculada.',
          ],
        },
        { status: 403 },
      ),
    };
  }
  const contaId = conta.contaId;
  return { contaId };
}

const ACOES: readonly string[] = ['pausar', 'retomar', 'cancelar'];

/** POST /api/campanhas/[id]/acoes — pausar, retomar ou cancelar a campanha. */
export async function POST(request: Request, contexto: { params: Promise<{ id: string }> }) {
  const autenticado = await contextoAutenticado();
  if ('erro' in autenticado) return autenticado.erro;
  const { id } = await contexto.params;

  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erros: ['Corpo do pedido inválido.'] }, { status: 422 });
  }
  const registro =
    typeof corpo === 'object' && corpo !== null ? (corpo as Record<string, unknown>) : {};
  const acao = typeof registro.acao === 'string' ? registro.acao : '';
  if (!ACOES.includes(acao)) {
    return NextResponse.json(
      { erros: ['Ação inválida: use pausar, retomar ou cancelar.'] },
      { status: 422 },
    );
  }

  try {
    const status = await mudarStatusCampanha(autenticado.contaId, id, acao as AcaoCampanha);
    return NextResponse.json({ status });
  } catch (causa) {
    const mensagem = causa instanceof Error ? causa.message : 'Não foi possível mudar a campanha.';
    return NextResponse.json({ erros: [mensagem] }, { status: 422 });
  }
}
