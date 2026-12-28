import 'server-only';

import { situacaoDaConta, type SituacaoConta } from '../conta/acesso';
import type { createSupabaseServerClient } from '@/lib/supabase/server';
import type { ModeloGuardado } from './tipos';
import type { ModeloValidado } from './validacao';
import type { ResultadoSubmissao } from './servico';

type ClienteSupabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Resolve a Conta do usuário logado pelo vínculo conta_usuarios (0001) e
 * distingue `sem_conta` de `bloqueada`.
 */
export async function resolverContaId(
  supabase: ClienteSupabase,
  userId: string,
): Promise<SituacaoConta> {
  const { data, error } = await supabase
    .from('conta_usuarios')
    .select('conta_id')
    .eq('user_id', userId)
    .limit(1);
  if (error || !data || data.length === 0) return situacaoDaConta(null);
  const contaId = (data[0] as { conta_id?: unknown } | undefined)?.conta_id;
  return situacaoDaConta(typeof contaId === 'string' ? contaId : null);
}

interface LinhaModelo {
  id: string;
  nome: string;
  categoria: string;
  categoria_aprovada: string | null;
  status: string;
  simulado: boolean;
  imagem_url: string;
  legenda: string;
  balao_2: string | null;
  balao_3: string | null;
  criado_em: string;
}

function paraGuardado(linha: LinhaModelo): ModeloGuardado {
  return {
    id: linha.id,
    nome: linha.nome,
    categoria: linha.categoria === 'utilidade' ? 'utilidade' : 'marketing',
    categoriaAprovada: (linha.categoria_aprovada as ModeloGuardado['categoriaAprovada']) ?? null,
    status: linha.status as ModeloGuardado['status'],
    simulado: linha.simulado,
    imagemUrl: linha.imagem_url,
    legenda: linha.legenda,
    balao2: linha.balao_2,
    balao3: linha.balao_3,
    criadoEm: linha.criado_em,
  };
}

/** Lista os Modelos da Conta, do mais novo para o mais antigo. */
export async function listarModelos(
  supabase: ClienteSupabase,
  contaId: string,
): Promise<ModeloGuardado[]> {
  const { data, error } = await supabase
    .from('modelos')
    .select(
      'id, nome, categoria, categoria_aprovada, status, simulado, imagem_url, legenda, balao_2, balao_3, criado_em',
    )
    .eq('conta_id', contaId)
    .order('criado_em', { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as LinhaModelo[]).map(paraGuardado);
}

/** Guarda o Modelo já submetido (ou simulado no sandbox), já escopado à Conta. */
export async function inserirModelo(
  supabase: ClienteSupabase,
  contaId: string,
  modelo: ModeloValidado,
  submissao: ResultadoSubmissao,
): Promise<ModeloGuardado> {
  const { data, error } = await supabase
    .from('modelos')
    .insert({
      conta_id: contaId,
      nome: modelo.nome,
      categoria: modelo.categoria,
      categoria_aprovada: submissao.categoriaAprovada,
      status: submissao.status,
      simulado: submissao.simulado,
      id_externo: submissao.idExterno,
      imagem_url: modelo.imagemUrl,
      legenda: modelo.legenda,
      balao_2: modelo.balao2,
      balao_3: modelo.balao3,
    })
    .select(
      'id, nome, categoria, categoria_aprovada, status, simulado, imagem_url, legenda, balao_2, balao_3, criado_em',
    )
    .single();
  if (error) {
    const sufixo =
      (error as { code?: string }).code === '23505'
        ? ': já existe uma mensagem com esse nome nesta conta.'
        : '';
    throw new Error(`${error.message}${sufixo}`);
  }
  return paraGuardado(data as LinhaModelo);
}
