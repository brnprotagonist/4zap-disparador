import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { listarEnviosDaCampanha } from '@/lib/campanhas/servidor';
import { obterContaIdDoUsuario } from '@/lib/listas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';

export const runtime = 'nodejs';

async function contextoAutenticado() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return {
      erro: NextResponse.json({ erros: ['Faça login para ver os envios.'] }, { status: 401 }),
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

/** GET /api/campanhas/[id] — envios da campanha, com o status de cada mensagem. */
export async function GET(_request: Request, contexto: { params: Promise<{ id: string }> }) {
  void _request;
  const autenticado = await contextoAutenticado();
  if ('erro' in autenticado) return autenticado.erro;
  const { id } = await contexto.params;
  try {
    const envios = await listarEnviosDaCampanha(autenticado.contaId, id);
    return NextResponse.json({ envios });
  } catch (causa) {
    const mensagem = causa instanceof Error ? causa.message : 'Não foi possível listar os envios.';
    return NextResponse.json({ erros: [mensagem] }, { status: 502 });
  }
}
