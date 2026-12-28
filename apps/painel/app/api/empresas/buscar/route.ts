import { NextResponse } from 'next/server';
import { contaTemRecursoOuNao, MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import {
  cnaesForaDaTabela,
  ehCursorCnpjaValido,
  type FiltrosBuscaEmpresas,
  type SituacaoEmpresa,
} from '@4zap/empresas';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { obterClienteCnpja, obterContaIdDoUsuario } from '@/lib/empresas/servidor';

export const runtime = 'nodejs';

const SITUACOES: readonly SituacaoEmpresa[] = ['ativa', 'suspensa', 'inapta', 'baixada', 'nula'];

function listaDeTextos(valor: unknown): string[] {
  if (!Array.isArray(valor)) return [];
  return valor.filter((item): item is string => typeof item === 'string');
}

/**
 * POST /api/empresas/buscar — filtros conferidos/editados pela pessoa
 * viram a busca no CNPJá. Exige login; a busca é da Conta do usuário.
 */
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
  const bruto = (typeof corpo === 'object' && corpo !== null ? corpo : {}) as Record<
    string,
    unknown
  >;
  if (bruto.cursor !== undefined && !ehCursorCnpjaValido(bruto.cursor)) {
    return NextResponse.json({ erro: 'Cursor de busca inválido.' }, { status: 400 });
  }
  const cursor = typeof bruto.cursor === 'string' ? bruto.cursor : undefined;
  const situacoes = listaDeTextos(bruto.situacoes).filter((item): item is SituacaoEmpresa =>
    SITUACOES.includes(item as SituacaoEmpresa),
  );
  const limiteBruto = typeof bruto.limite === 'number' ? bruto.limite : 50;
  const filtros: FiltrosBuscaEmpresas = {
    cnaes: listaDeTextos(bruto.cnaes),
    cidades: listaDeTextos(bruto.cidades),
    codigosMunicipioIbge: listaDeTextos(bruto.codigosMunicipioIbge),
    ufs: listaDeTextos(bruto.ufs),
    situacoes: situacoes.length > 0 ? situacoes : ['ativa'],
    limite: Math.min(Math.max(Math.trunc(limiteBruto), 1), 250),
    somenteCelular: bruto.somenteCelular === true,
    ...(cursor !== undefined ? { cursor } : {}),
  };
  const cnaes = filtros.cnaes ?? [];
  const cidades = filtros.cidades ?? [];
  const codigosIbge = filtros.codigosMunicipioIbge ?? [];
  const foraDaTabela = cnaesForaDaTabela(cnaes);
  if (foraDaTabela.length > 0) {
    return NextResponse.json(
      {
        erro: `Código CNAE não encontrado na tabela oficial do IBGE: ${foraDaTabela.join(', ')}. Confira o número digitado.`,
      },
      { status: 400 },
    );
  }
  if (cnaes.length === 0 && cidades.length === 0 && codigosIbge.length === 0) {
    return NextResponse.json(
      { erro: 'Informe ao menos um CNAE ou uma cidade para buscar.' },
      { status: 400 },
    );
  }

  try {
    const cliente = obterClienteCnpja();
    const resultado = await cliente.pesquisar(filtros);
    return NextResponse.json({
      empresas: resultado.empresas,
      total: resultado.total,
      ...(resultado.nextCursor !== undefined ? { nextCursor: resultado.nextCursor } : {}),
      consultasCacheEstimadas: resultado.consultasCacheEstimadas,
      uso: cliente.lerUso(),
    });
  } catch (erro) {
    const mensagem = erro instanceof Error ? erro.message : 'Não foi possível buscar empresas.';
    const status = mensagem.includes('Cota de consultas') ? 429 : 502;
    return NextResponse.json({ erro: mensagem }, { status });
  }
}
