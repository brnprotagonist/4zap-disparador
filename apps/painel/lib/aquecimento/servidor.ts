import 'server-only';

import type { CanalWhatsApp, Qualidade } from '@4zap/whatsapp';
import type { createAdminClient } from '@/lib/supabase/server-admin';
import { diaEmBrasilia } from '../protecoes/relatorio-diario';
import {
  avaliarAquecimento,
  detectarNumeroNovo,
  diasSeguidosDeEnvio,
  iniciarTrajetoria,
  type DeteccaoNumero,
  type Degrau,
  type DesempenhoDoDegrau,
  type EstadoAquecimento,
  type OrigemNumero,
} from './trajetoria';

// O cliente administrativo ignora o RLS: toda leitura e escrita filtra por conta_id.
type ClienteAdmin = ReturnType<typeof createAdminClient>;

const SAIRAM = ['enviada', 'entregue', 'lida', 'respondida', 'incerto'];
const DIAS_PARA_SEQUENCIA = 45;

interface LinhaAquecimento {
  conta_id: string;
  resposta_conexao: OrigemNumero;
  origem: OrigemNumero;
  inicio: string;
  degrau: number;
  degrau_desde: string;
  parado: boolean;
  limite_diario: number;
  avaliado_em: string | null;
  desceu_em: string | null;
}

const COLUNAS =
  'conta_id,resposta_conexao,origem,inicio,degrau,degrau_desde,parado,limite_diario,avaliado_em,desceu_em';

function deLinha(linha: LinhaAquecimento): EstadoAquecimento {
  return {
    respostaConexao: linha.resposta_conexao,
    origem: linha.origem,
    inicio: linha.inicio,
    degrau: linha.degrau as Degrau,
    degrauDesde: linha.degrau_desde,
    parado: linha.parado,
    limiteDiario: linha.limite_diario,
    avaliadoEm: linha.avaliado_em,
    desceuEm: linha.desceu_em,
  };
}

function paraLinha(contaId: string, estado: EstadoAquecimento) {
  return {
    conta_id: contaId,
    resposta_conexao: estado.respostaConexao,
    origem: estado.origem,
    inicio: estado.inicio,
    degrau: estado.degrau,
    degrau_desde: estado.degrauDesde,
    parado: estado.parado,
    limite_diario: estado.limiteDiario,
    avaliado_em: estado.avaliadoEm,
    desceu_em: estado.desceuEm,
    atualizado_em: new Date().toISOString(),
  };
}

/** Meia-noite de Brasília (UTC-3, sem horário de verão desde 2019). */
function inicioDoDia(dia: string): string {
  return `${dia}T00:00:00-03:00`;
}

export function hojeEmBrasilia(agora: Date = new Date()): string {
  return diaEmBrasilia(agora) ?? agora.toISOString().slice(0, 10);
}

export async function lerEstadoAquecimento(
  supabase: ClienteAdmin,
  contaId: string,
): Promise<EstadoAquecimento | null> {
  const { data, error } = await supabase
    .from('aquecimento_numero')
    .select(COLUNAS)
    .eq('conta_id', contaId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? deLinha(data as unknown as LinhaAquecimento) : null;
}

async function lerDesempenho(
  supabase: ClienteAdmin,
  contaId: string,
  desde: string,
  hoje: string,
): Promise<DesempenhoDoDegrau> {
  if (desde >= hoje) return { enviados: 0, respondidos: 0 };
  const { data, error } = await supabase
    .from('envios')
    .select('status')
    .eq('conta_id', contaId)
    .in('status', SAIRAM)
    .gte('enviado_em', inicioDoDia(desde))
    .lt('enviado_em', inicioDoDia(hoje));
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as { status: string }[];
  return {
    enviados: linhas.length,
    respondidos: linhas.filter((linha) => linha.status === 'respondida').length,
  };
}

/**
 * Avalia a trajetória de cada Conta (ou só de `contaId`) com a Qualidade
 * do Número que acabou de ser lida e grava o novo limite diário, que o
 * claim da fila respeita (migration 0009).
 */
export async function avaliarAquecimentoNoBanco(entrada: {
  supabase: ClienteAdmin;
  qualidade: Qualidade;
  contaId?: string;
  agora?: Date;
}): Promise<void> {
  const { supabase, qualidade, contaId } = entrada;
  const hoje = hojeEmBrasilia(entrada.agora);
  let consulta = supabase.from('aquecimento_numero').select(COLUNAS);
  if (contaId !== undefined) consulta = consulta.eq('conta_id', contaId);
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);

  for (const linha of (data ?? []) as unknown as LinhaAquecimento[]) {
    const atual = deLinha(linha);
    const desempenho = await lerDesempenho(supabase, linha.conta_id, atual.degrauDesde, hoje);
    const { estado } = avaliarAquecimento({ estado: atual, hoje, qualidade, desempenho });
    if (JSON.stringify(estado) === JSON.stringify(atual)) continue;
    const { error: erroGravar } = await supabase
      .from('aquecimento_numero')
      .update(paraLinha(linha.conta_id, estado))
      .eq('conta_id', linha.conta_id);
    if (erroGravar) throw new Error(erroGravar.message);
  }
}

/** Limite diário que o claim aplica: o menor entre 250 e a trajetória. */
export async function lerLimiteAquecimento(supabase: ClienteAdmin): Promise<number> {
  const { data, error } = await supabase.rpc('limite_aquecimento');
  if (error) throw new Error(error.message);
  return typeof data === 'number' ? data : Number(data ?? 0);
}

export async function lerDiasSeguidosDeEnvio(
  supabase: ClienteAdmin,
  contaId: string,
  agora: Date = new Date(),
): Promise<number> {
  const desde = new Date(agora.getTime() - DIAS_PARA_SEQUENCIA * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from('envios')
    .select('enviado_em')
    .eq('conta_id', contaId)
    .in('status', SAIRAM)
    .gte('enviado_em', desde);
  if (error) throw new Error(error.message);
  const dias = new Set<string>();
  for (const linha of (data ?? []) as { enviado_em: string | null }[]) {
    const dia = linha.enviado_em ? diaEmBrasilia(linha.enviado_em) : null;
    if (dia) dias.add(dia);
  }
  return diasSeguidosDeEnvio(dias, hojeEmBrasilia(agora));
}

async function contarHistoricoEnvios(supabase: ClienteAdmin, contaId: string): Promise<number> {
  const { count, error } = await supabase
    .from('envios')
    .select('id', { count: 'exact', head: true })
    .eq('conta_id', contaId)
    .in('status', SAIRAM);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export class ErroTrajetoriaJaIniciada extends Error {
  override name = 'ErroTrajetoriaJaIniciada';
}

/**
 * Responde a pergunta da conexão e começa a trajetória com os três sinais:
 * a resposta, os dados da Meta (pelo canal) e o histórico de envios.
 * Uma trajetória começada não recomeça por aqui: isso pularia etapas.
 */
export async function iniciarAquecimento(entrada: {
  supabase: ClienteAdmin;
  canal: CanalWhatsApp | null;
  contaId: string;
  resposta: OrigemNumero;
  agora?: Date;
}): Promise<{ estado: EstadoAquecimento; deteccao: DeteccaoNumero }> {
  const { supabase, canal, contaId, resposta } = entrada;
  if (await lerEstadoAquecimento(supabase, contaId)) {
    throw new ErroTrajetoriaJaIniciada('A trajetória de aquecimento já começou para este Número.');
  }

  let meta: { qualidade: Qualidade; limiteEmpresas24h: number | null } | null = null;
  if (canal) {
    try {
      const info = await canal.lerQualidadeNumero();
      meta = { qualidade: info.qualidade, limiteEmpresas24h: info.limiteEmpresas24h };
    } catch {
      meta = null;
    }
  }
  let historicoEnvios: number | null;
  try {
    historicoEnvios = await contarHistoricoEnvios(supabase, contaId);
  } catch {
    historicoEnvios = null;
  }

  const deteccao = detectarNumeroNovo({ respostaConexao: resposta, meta, historicoEnvios });
  const estado = iniciarTrajetoria(deteccao, resposta, hojeEmBrasilia(entrada.agora));
  const { error } = await supabase.from('aquecimento_numero').insert(paraLinha(contaId, estado));
  if (error) {
    if (error.code === '23505') {
      throw new ErroTrajetoriaJaIniciada(
        'A trajetória de aquecimento já começou para este Número.',
      );
    }
    throw new Error(error.message);
  }
  return { estado, deteccao };
}
