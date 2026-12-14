import 'server-only';

import type { CanalWhatsApp } from '@4zap/whatsapp';
import { createAdminClient } from '@/lib/supabase/server-admin';
import {
  aplicarProtecoesDeQualidade,
  type CampanhaParaProtecao,
  type AcaoAplicadaQualidade,
} from './qualidade';

/**
 * Proteções sobre o banco: lê as Campanhas ativas/pausadas (com o nome do
 * Modelo), aplica pausa/parada por qualidade gravando `aviso_pausa`, e
 * conta os telefones distintos enviados nas últimas 24h para o teto da
 * Meta. O cliente administrativo ignora o RLS: toda escrita filtra por
 * conta_id. Sem `contaId`, vale para todas as Contas (a fila roda global;
 * na primeira versão há um único Número/Conta).
 */

type ClienteAdmin = ReturnType<typeof createAdminClient>;

interface LinhaCampanhaProtecao {
  id: string;
  conta_id: string;
  modelo_id: string;
  status: string;
}

async function listarCampanhasParaProtecao(
  supabase: ClienteAdmin,
  contaId?: string,
): Promise<CampanhaParaProtecao[]> {
  let consulta = supabase
    .from('campanhas')
    .select('id,conta_id,modelo_id,status')
    .in('status', ['ativa', 'pausada']);
  if (contaId) consulta = consulta.eq('conta_id', contaId);
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as unknown as LinhaCampanhaProtecao[];
  if (linhas.length === 0) return [];

  const modeloIds = [...new Set(linhas.map((linha) => linha.modelo_id))];
  let modelosConsulta = supabase.from('modelos').select('id,nome').in('id', modeloIds);
  if (contaId) modelosConsulta = modelosConsulta.eq('conta_id', contaId);
  const { data: modelos, error: erroModelos } = await modelosConsulta;
  if (erroModelos) throw new Error(erroModelos.message);
  const nomePorModelo = new Map(
    (modelos ?? []).map((linha) => [linha.id as string, linha.nome as string]),
  );

  return linhas.map((linha) => ({
    campanhaId: linha.id,
    contaId: linha.conta_id,
    nomeModelo: nomePorModelo.get(linha.modelo_id) ?? '',
    status: linha.status,
  }));
}

async function atualizarCampanhaPorQualidade(
  supabase: ClienteAdmin,
  campanha: CampanhaParaProtecao,
  novoStatus: 'pausada' | 'parada',
  aviso: string,
): Promise<void> {
  const agora = new Date().toISOString();
  let consulta = supabase
    .from('campanhas')
    .update({
      status: novoStatus,
      aviso_pausa: aviso,
      erro_pausa_codigo: null,
      pausa_em: agora,
      atualizado_em: agora,
    })
    .eq('conta_id', campanha.contaId)
    .eq('id', campanha.campanhaId);
  // Amarela só pausa quem está ativa; vermelha também derruba a pausada.
  consulta =
    novoStatus === 'pausada'
      ? consulta.eq('status', 'ativa')
      : consulta.in('status', ['ativa', 'pausada']);
  const { error } = await consulta;
  if (error) throw new Error(error.message);
}

export interface ResultadoProtecoesBanco {
  qualidadeNumero: AcaoAplicadaQualidade['qualidadeNumero'];
  acoes: AcaoAplicadaQualidade[];
}

/**
 * Lê qualidade do Número e dos Modelos pelo canal e pausa/para as
 * Campanhas correspondentes. Usado no início de cada rodada da fila e ao
 * carregar a aba Número.
 */
export async function aplicarProtecoesQualidadeNoBanco(
  canal: CanalWhatsApp,
  contaId?: string,
  supabase: ClienteAdmin = createAdminClient(),
): Promise<ResultadoProtecoesBanco> {
  return aplicarProtecoesDeQualidade({
    lerQualidadeNumero: async () => (await canal.lerQualidadeNumero()).qualidade,
    lerQualidadeModelo: async (nome) => (await canal.lerModelo(nome)).qualidade,
    listarCampanhas: () => listarCampanhasParaProtecao(supabase, contaId),
    aoPausar: (campanha, aviso) =>
      atualizarCampanhaPorQualidade(supabase, campanha, 'pausada', aviso),
    aoParar: (campanha, aviso) =>
      atualizarCampanhaPorQualidade(supabase, campanha, 'parada', aviso),
  });
}

/**
 * Telefones distintos com envio nas últimas 24h (base do teto de 250):
 * status já saídos com `enviado_em` na janela. Sem `contaId`, de todas
 * as Contas (um único Número na primeira versão).
 */
export async function obterTelefonesDistintos24h(
  contaId?: string,
  supabase: ClienteAdmin = createAdminClient(),
): Promise<string[]> {
  const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  let consulta = supabase
    .from('envios')
    .select('telefone_e164')
    .in('status', ['enviada', 'entregue', 'lida', 'respondida'])
    .gte('enviado_em', desde);
  if (contaId) consulta = consulta.eq('conta_id', contaId);
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return [...new Set((data ?? []).map((linha) => linha.telefone_e164 as string))];
}
