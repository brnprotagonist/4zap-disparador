import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { obterContaIdDoUsuario } from '@/lib/listas/servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';

export async function contextoAutenticado(): Promise<{ contaId: string } | { erro: NextResponse }> {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return {
      erro: NextResponse.json({ erros: ['Faça login para ver o Número.'] }, { status: 401 }),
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
