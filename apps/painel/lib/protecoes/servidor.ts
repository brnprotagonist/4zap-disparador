import 'server-only';

import type { CanalWhatsApp } from '@4zap/whatsapp';
import { createAdminClient } from '@/lib/supabase/server-admin';
import {
  aplicarProtecoesDeQualidade,
  type CampanhaParaProtecao,
  type AcaoAplicadaQualidade,
  type Qualidade,
} from './qualidade';
import { checklistVazio, type ChecklistPerfil } from './perfil';
import { agruparRelatorioDiario, type LinhaRelatorioDiario } from './relatorio-diario';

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

interface LinhaPerfilNumero {
  logo: boolean;
  descricao: boolean;
  horario: boolean;
  endereco: boolean;
  site: boolean;
}

/** Checklist manual de perfil completo da Conta (migração 0008). */
export async function lerPerfilNumero(
  contaId: string,
  supabase: ClienteAdmin = createAdminClient(),
): Promise<ChecklistPerfil> {
  const { data, error } = await supabase
    .from('perfis_numero')
    .select('logo,descricao,horario,endereco,site')
    .eq('conta_id', contaId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return checklistVazio();
  const linha = data as unknown as LinhaPerfilNumero;
  return {
    logo: linha.logo === true,
    descricao: linha.descricao === true,
    horario: linha.horario === true,
    endereco: linha.endereco === true,
    site: linha.site === true,
  };
}

/** Grava o checklist manual de perfil completo da Conta. */
export async function salvarPerfilNumero(
  contaId: string,
  checklist: ChecklistPerfil,
  supabase: ClienteAdmin = createAdminClient(),
): Promise<ChecklistPerfil> {
  const { error } = await supabase.from('perfis_numero').upsert(
    {
      conta_id: contaId,
      logo: checklist.logo,
      descricao: checklist.descricao,
      horario: checklist.horario,
      endereco: checklist.endereco,
      site: checklist.site,
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: 'conta_id' },
  );
  if (error) throw new Error(error.message);
  return checklist;
}

export interface QualidadeModeloGuardado {
  nome: string;
  qualidade: Qualidade;
  status: string;
  categoria: string;
}

/**
 * Qualidade de cada Modelo guardado da Conta, lida do canal. Sem canal
 * (modo sandbox) ou com falha de leitura, fica `desconhecida`.
 */
export async function listarQualidadesModelos(
  canal: CanalWhatsApp | null,
  contaId: string,
  supabase: ClienteAdmin = createAdminClient(),
): Promise<QualidadeModeloGuardado[]> {
  const { data, error } = await supabase
    .from('modelos')
    .select('nome,status,categoria')
    .eq('conta_id', contaId)
    .order('criado_em', { ascending: false });
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as unknown as Array<{
    nome: string;
    status: string;
    categoria: string;
  }>;
  const resultado: QualidadeModeloGuardado[] = [];
  for (const linha of linhas) {
    let qualidade: Qualidade = 'desconhecida';
    let status = linha.status;
    let categoria = linha.categoria;
    if (canal) {
      try {
        const info = await canal.lerModelo(linha.nome);
        qualidade = info.qualidade;
        status = info.status;
        categoria = info.categoria;
      } catch {
        qualidade = 'desconhecida';
      }
    }
    resultado.push({ nome: linha.nome, qualidade, status, categoria });
  }
  return resultado;
}

/**
 * Relatório diário dos últimos 30 dias: entregues, lidas, respostas,
 * saídas (não aceitou contato) e a qualidade corrente de hoje.
 */
export async function lerRelatorioDiario(
  contaId: string,
  qualidadeAtual: Qualidade,
  supabase: ClienteAdmin = createAdminClient(),
): Promise<LinhaRelatorioDiario[]> {
  const desde = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const hoje = new Date().toISOString().slice(0, 10);
  const [enviosRes, respostasRes, saidasRes] = await Promise.all([
    supabase
      .from('envios')
      .select('status,enviado_em,atualizado_em')
      .eq('conta_id', contaId)
      .gte('atualizado_em', desde)
      .limit(10000),
    supabase
      .from('respostas')
      .select('recebida_em')
      .eq('conta_id', contaId)
      .gte('recebida_em', desde)
      .limit(10000),
    supabase
      .from('nao_aceitou_contato')
      .select('criado_em')
      .eq('conta_id', contaId)
      .gte('criado_em', desde)
      .limit(10000),
  ]);
  if (enviosRes.error) throw new Error(enviosRes.error.message);
  if (respostasRes.error) throw new Error(respostasRes.error.message);
  if (saidasRes.error) throw new Error(saidasRes.error.message);
  return agruparRelatorioDiario({
    envios: (enviosRes.data ?? []).map((linha) => ({
      status: linha.status as string,
      enviadoEm: (linha.enviado_em as string | null) ?? null,
      atualizadoEm: (linha.atualizado_em as string | null) ?? null,
    })),
    respostas: (respostasRes.data ?? []).map((linha) => ({
      recebidaEm: linha.recebida_em as string,
    })),
    saidas: (saidasRes.data ?? []).map((linha) => ({
      criadoEm: linha.criado_em as string,
    })),
    qualidadeAtual,
    hoje,
  });
}
