import 'server-only';

import { MENSAGEM_CONTA_BLOQUEADA, type SituacaoConta } from '../conta/acesso';
import { createAdminClient } from '@/lib/supabase/server-admin';
import type { AvisoPausaCampanha, RespostaGuardada } from './tipos';

/**
 * Leitura da aba Respostas: caixa de entrada só de leitura, sempre
 * filtrando por conta_id (o cliente administrativo ignora o RLS).
 * Nenhuma função aqui envia mensagem: o painel nunca responde texto livre.
 */

interface LinhaResposta {
  id: string;
  campanha_id: string | null;
  telefone_e164: string;
  razao_social: string;
  texto: string;
  tipo_mensagem: string;
  classificacao: string | null;
  custo_ia_usd: number | string | null;
  recebida_em: string;
}

/** Respostas da Conta, da mais recente para a mais antiga, com a Campanha ligada. */
export async function listarRespostasDaConta(
  contaId: string,
  limite = 100,
): Promise<RespostaGuardada[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('respostas')
    .select(
      'id,campanha_id,telefone_e164,razao_social,texto,tipo_mensagem,classificacao,custo_ia_usd,recebida_em',
    )
    .eq('conta_id', contaId)
    .order('recebida_em', { ascending: false })
    .limit(limite);
  if (error || !data) {
    throw new Error(error?.message ?? 'Não foi possível listar as respostas.');
  }

  const linhas = data as unknown as LinhaResposta[];
  const campanhaIds = [
    ...new Set(linhas.map((linha) => linha.campanha_id).filter((id): id is string => id !== null)),
  ];
  const nomePorCampanha = new Map<string, string>();
  if (campanhaIds.length > 0) {
    const { data: campanhas } = await supabase
      .from('campanhas')
      .select('id,nome')
      .eq('conta_id', contaId)
      .in('id', campanhaIds);
    for (const campanha of campanhas ?? []) {
      nomePorCampanha.set(campanha.id as string, campanha.nome as string);
    }
  }

  return linhas.map((linha) => ({
    id: linha.id,
    telefoneE164: linha.telefone_e164,
    razaoSocial: linha.razao_social,
    texto: linha.texto,
    tipoMensagem: linha.tipo_mensagem,
    nomeCampanha:
      linha.campanha_id !== null ? (nomePorCampanha.get(linha.campanha_id) ?? null) : null,
    classificacao: (linha.classificacao as RespostaGuardada['classificacao']) ?? null,
    custoIaUsd: linha.custo_ia_usd !== null ? Number(linha.custo_ia_usd) : null,
    recebidaEm: linha.recebida_em,
  }));
}

/** Avisos das pausas automáticas (erros 131048/131049) das Campanhas da Conta. */
export async function listarAvisosPausaDaConta(contaId: string): Promise<AvisoPausaCampanha[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('campanhas')
    .select('id,nome,aviso_pausa,erro_pausa_codigo,pausa_em')
    .eq('conta_id', contaId)
    .not('aviso_pausa', 'is', null)
    .order('pausa_em', { ascending: false });
  if (error || !data) {
    throw new Error(error?.message ?? 'Não foi possível listar os avisos de pausa.');
  }
  return data.map((linha) => ({
    campanhaId: linha.id as string,
    nomeCampanha: linha.nome as string,
    aviso: linha.aviso_pausa as string,
    codigoErro: (linha.erro_pausa_codigo as number | null) ?? null,
    pausaEm: (linha.pausa_em as string | null) ?? null,
  }));
}

export interface CaixaDeRespostas {
  respostas: RespostaGuardada[];
  avisos: AvisoPausaCampanha[];
  erroCarregar: string | null;
}

/**
 * O que a aba Respostas mostra para a situação da Conta do usuário: Conta
 * bloqueada ou sem vínculo não lê nada e devolve só a mensagem.
 */
export async function carregarCaixaDeRespostas(conta: SituacaoConta): Promise<CaixaDeRespostas> {
  if (conta.situacao !== 'ok') {
    return {
      respostas: [],
      avisos: [],
      erroCarregar:
        conta.situacao === 'bloqueada' ? MENSAGEM_CONTA_BLOQUEADA : 'Usuário sem conta vinculada.',
    };
  }
  try {
    const [respostas, avisos] = await Promise.all([
      listarRespostasDaConta(conta.contaId),
      listarAvisosPausaDaConta(conta.contaId),
    ]);
    return { respostas, avisos, erroCarregar: null };
  } catch (causa) {
    return {
      respostas: [],
      avisos: [],
      erroCarregar:
        causa instanceof Error ? causa.message : 'Não foi possível carregar as respostas.',
    };
  }
}
