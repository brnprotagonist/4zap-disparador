import { NextResponse } from 'next/server';
import { contaTemRecursoOuNao, MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { getUsuarioAtual } from '@/lib/supabase/server';
import {
  obterContaIdDoUsuario,
  salvarEmpresasNaLista,
  validarEmpresasParaSalvar,
} from '@/lib/empresas/servidor';
import type { SituacaoEmpresa } from '@4zap/empresas';

export const runtime = 'nodejs';

/**
 * POST /api/empresas/salvar — grava as empresas escolhidas numa Lista
 * da Conta do usuário logado (nunca de outra Conta).
 */
export async function POST(request: Request) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erro: 'Faça login para salvar empresas.' }, { status: 401 });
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
  if (!(await contaTemRecursoOuNao(contaId, 'busca_cnpj'))) {
    return NextResponse.json({ erro: 'Não encontrado.' }, { status: 404 });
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
  const nomeLista = typeof bruto.nomeLista === 'string' ? bruto.nomeLista.trim() : '';
  if (nomeLista.length === 0) {
    return NextResponse.json({ erro: 'Dê um nome para a lista.' }, { status: 400 });
  }
  const empresas = validarEmpresasParaSalvar(bruto.empresas);
  if (empresas.length === 0) {
    return NextResponse.json({ erro: 'Nenhuma empresa válida para salvar.' }, { status: 400 });
  }

  try {
    const resultado = await salvarEmpresasNaLista(
      contaId,
      nomeLista,
      empresas.map((empresa) => ({
        ...empresa,
        situacao: (['ativa', 'suspensa', 'inapta', 'baixada', 'nula'].includes(empresa.situacao)
          ? empresa.situacao
          : 'desconhecida') as SituacaoEmpresa | 'desconhecida',
      })),
    );
    // `id` é o campo que o modal entrega em aoSalvar; `listaId` e os demais continuam.
    return NextResponse.json({ ...resultado, id: resultado.listaId }, { status: 201 });
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : 'Não foi possível salvar a lista.';
    return NextResponse.json({ erro: mensagem }, { status: 502 });
  }
}
