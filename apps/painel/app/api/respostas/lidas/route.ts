import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { obterContaIdDoUsuario } from '@/lib/listas/servidor';
import { marcarRespostasLidas } from '@/lib/respostas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAXIMO_IDS = 100;

/** Lê `{ respostaIds }` do corpo; null quando não é uma lista de 1 a 100 UUIDs. */
export function lerRespostaIds(corpo: unknown): string[] | null {
  if (typeof corpo !== 'object' || corpo === null || Array.isArray(corpo)) return null;
  const { respostaIds } = corpo as Record<string, unknown>;
  if (!Array.isArray(respostaIds)) return null;
  if (respostaIds.length < 1 || respostaIds.length > MAXIMO_IDS) return null;
  if (!respostaIds.every((id): id is string => typeof id === 'string' && UUID.test(id))) {
    return null;
  }
  return respostaIds;
}

/** POST /api/respostas/lidas — marca respostas da Conta da sessão como lidas. */
export async function POST(request: Request) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json(
      { erros: ['Faça login para marcar as respostas como lidas.'] },
      { status: 401 },
    );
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

  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    corpo = null;
  }
  const respostaIds = lerRespostaIds(corpo);
  if (respostaIds === null) {
    return NextResponse.json(
      { erros: [`Corpo inválido: informe respostaIds com 1 a ${MAXIMO_IDS} UUIDs.`] },
      { status: 422 },
    );
  }

  try {
    const lidas = await marcarRespostasLidas(conta.contaId, respostaIds);
    return NextResponse.json({ lidas });
  } catch (causa) {
    const mensagem =
      causa instanceof Error ? causa.message : 'Não foi possível marcar as respostas como lidas.';
    return NextResponse.json({ erros: [mensagem] }, { status: 500 });
  }
}
