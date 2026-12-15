import { NextResponse } from 'next/server';
import { contaTemRecursoOuNao, MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { obterClienteIaFiltros, obterContaIdDoUsuario } from '@/lib/empresas/servidor';

export const runtime = 'nodejs';

/** POST /api/empresas/frase — frase do público vira filtros (IA). Exige login. */
export async function POST(request: Request) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return NextResponse.json({ erro: 'Faça login para buscar empresas.' }, { status: 401 });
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
  const frase =
    typeof corpo === 'object' && corpo !== null && 'frase' in corpo
      ? String((corpo as { frase: unknown }).frase ?? '')
      : '';
  if (frase.trim().length === 0) {
    return NextResponse.json({ erro: 'Escreva o público numa frase.' }, { status: 400 });
  }

  try {
    const resultado = await obterClienteIaFiltros().converter(frase);
    return NextResponse.json({
      filtros: resultado.filtros,
      cnaes: resultado.filtros.cnaes.map((cnae) => cnae.codigo),
      cidades: resultado.filtros.cidades.map((cidade) => cidade.nome),
      ufs: resultado.filtros.cidades.map((cidade) => cidade.uf),
      tokensEntrada: resultado.tokensEntrada,
      tokensSaida: resultado.tokensSaida,
      custoEstimadoUsd: resultado.custoEstimadoUsd,
    });
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : 'Não foi possível converter a frase.';
    return NextResponse.json({ erro: mensagem }, { status: 502 });
  }
}
