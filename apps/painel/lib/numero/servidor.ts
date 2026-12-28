import 'server-only';

import type { CanalWhatsApp, ModoCanal, Qualidade } from '@4zap/whatsapp';
import { lerUsoKapsoMes } from '@/lib/campanhas/servidor';
import { obterCanalEModo } from '@/lib/modelos/canal-servidor';
import { createAdminClient } from '@/lib/supabase/server-admin';
import {
  avaliarAquecimentoNoBanco,
  hojeEmBrasilia,
  iniciarAquecimento,
  lerDiasSeguidosDeEnvio,
  lerEstadoAquecimento,
} from '../aquecimento/servidor';
import {
  resumirAquecimento,
  type OrigemNumero,
  type ResumoAquecimento,
} from '../aquecimento/trajetoria';
import { STATUS_ENVIADOS } from '../painel/envio-status';
import { janelaDoDiaEmBrasilia } from './tela';
import { LIMITE_META_24H } from '../protecoes/limite-24h';
import { checklistVazio, type ChecklistPerfil } from '../protecoes/perfil';
import { agruparRelatorioDiario, diaEmBrasilia } from '../protecoes/relatorio-diario';
import { aplicarProtecoesQualidadeNoBanco, contarTelefones24h } from '../protecoes/servidor';
import { avaliarUsoKapsoMes, type AvaliacaoUsoKapso } from '../protecoes/uso-kapso';
import type { CampanhaComAviso, DadosAquecimento, DadosNumero } from './tipos';

type ClienteAdmin = ReturnType<typeof createAdminClient>;

const DIAS_DO_RELATORIO = 14;

async function lerPerfil(supabase: ClienteAdmin, contaId: string): Promise<ChecklistPerfil> {
  const { data, error } = await supabase
    .from('perfis_numero')
    .select('logo,descricao,horario,endereco,site')
    .eq('conta_id', contaId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? (data as ChecklistPerfil) : checklistVazio();
}

async function lerRelatorio(supabase: ClienteAdmin, contaId: string, agora: Date) {
  const desde = new Date(agora.getTime() - DIAS_DO_RELATORIO * 24 * 60 * 60 * 1000);
  const desdeIso = desde.toISOString();
  const [envios, respostas, saidas, qualidades] = await Promise.all([
    supabase
      .from('envios')
      .select('status,enviado_em')
      .eq('conta_id', contaId)
      .gte('enviado_em', desdeIso),
    supabase
      .from('respostas')
      .select('recebida_em')
      .eq('conta_id', contaId)
      .gte('recebida_em', desdeIso),
    supabase
      .from('nao_aceitou_contato')
      .select('criado_em')
      .eq('conta_id', contaId)
      .gte('criado_em', desdeIso),
    supabase
      .from('qualidade_numero_diaria')
      .select('dia,qualidade')
      .eq('conta_id', contaId)
      .gte('dia', diaEmBrasilia(desde) ?? desdeIso.slice(0, 10)),
  ]);
  const erro = envios.error ?? respostas.error ?? saidas.error ?? qualidades.error;
  if (erro) throw new Error(erro.message);

  const qualidadePorDia: Record<string, Qualidade> = {};
  for (const linha of qualidades.data ?? []) {
    qualidadePorDia[linha.dia as string] = linha.qualidade as Qualidade;
  }
  return agruparRelatorioDiario({
    envios: (envios.data ?? []).map((linha) => ({
      status: linha.status as string,
      enviadoEm: (linha.enviado_em as string | null) ?? null,
    })),
    respostasRecebidasEm: (respostas.data ?? []).map((linha) => linha.recebida_em as string),
    saidasCriadasEm: (saidas.data ?? []).map((linha) => linha.criado_em as string),
    qualidadePorDia,
  });
}

async function contarEnviadosHoje(
  supabase: ClienteAdmin,
  contaId: string,
  agora: Date,
): Promise<number> {
  const { inicio, fim } = janelaDoDiaEmBrasilia(agora);
  const { count, error } = await supabase
    .from('envios')
    .select('id', { count: 'exact', head: true })
    .eq('conta_id', contaId)
    .in('status', [...STATUS_ENVIADOS])
    .gte('enviado_em', inicio)
    .lt('enviado_em', fim);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function lerCampanhasComAviso(
  supabase: ClienteAdmin,
  contaId: string,
): Promise<CampanhaComAviso[]> {
  const { data, error } = await supabase
    .from('campanhas')
    .select('id,nome,status,aviso_pausa')
    .eq('conta_id', contaId)
    .in('status', ['pausada', 'parada'])
    .order('atualizado_em', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((linha) => ({
    id: linha.id as string,
    nome: linha.nome as string,
    status: linha.status as string,
    aviso: (linha.aviso_pausa as string | null) ?? null,
  }));
}

async function lerAquecimento(
  supabase: ClienteAdmin,
  contaId: string,
  qualidadeNumero: Qualidade | null,
  agora: Date,
  avisos: string[],
): Promise<DadosAquecimento> {
  const sinais: DadosAquecimento['sinais'] = {
    limiteDiario: LIMITE_META_24H,
    diasSeguidosDeEnvio: null,
    qualidade: qualidadeNumero,
  };
  if (qualidadeNumero !== null) {
    try {
      await avaliarAquecimentoNoBanco({ supabase, qualidade: qualidadeNumero, contaId, agora });
    } catch {
      avisos.push('Não foi possível atualizar o Degrau do aquecimento agora.');
    }
  }
  try {
    sinais.diasSeguidosDeEnvio = await lerDiasSeguidosDeEnvio(supabase, contaId, agora);
  } catch {
    avisos.push('Não foi possível contar os dias seguidos de envio agora.');
  }
  try {
    const estado = await lerEstadoAquecimento(supabase, contaId);
    if (!estado) {
      // Sem trajetória nenhuma Campanha é confirmada.
      sinais.limiteDiario = 0;
      return { resumo: null, sinais };
    }
    const resumo = resumirAquecimento(estado, hojeEmBrasilia(agora));
    sinais.limiteDiario = Math.min(LIMITE_META_24H, resumo.limiteDiario);
    return { resumo, sinais };
  } catch {
    avisos.push('Não foi possível ler a trajetória de aquecimento agora.');
    return { resumo: null, sinais };
  }
}

/**
 * Carrega a aba Número. Ao abrir, a Qualidade é lida e aplicada às
 * Campanhas da Conta (amarela pausa, vermelha para). Canal sem
 * configuração ou fora do ar vira aviso, sem derrubar a página.
 */
export async function carregarNumero(
  contaId: string,
  agora: Date = new Date(),
): Promise<DadosNumero> {
  const supabase = createAdminClient();
  const avisos: string[] = [];
  let modo: ModoCanal | null = null;
  let canal: CanalWhatsApp | null = null;
  try {
    ({ canal, modo } = obterCanalEModo());
  } catch (causa) {
    const motivo = causa instanceof Error ? causa.message : 'erro desconhecido';
    avisos.push(
      `Canal do WhatsApp não configurado (${motivo}). A qualidade e o uso da Kapso não foram lidos.`,
    );
  }
  if (modo === 'sandbox') {
    avisos.push('Modo sandbox: a qualidade do Número e o uso da Kapso não são lidos.');
  }

  let qualidadeNumero: Qualidade | null = null;
  let limiteTier: string | null = null;
  let uso: AvaliacaoUsoKapso | null = null;
  if (canal) {
    try {
      const infoNumero = await canal.lerQualidadeNumero();
      limiteTier = infoNumero.limiteTier || null;
      const resultado = await aplicarProtecoesQualidadeNoBanco({
        canal,
        supabase,
        exigirQualidadeNumero: false,
        contaId,
        infoNumero,
      });
      qualidadeNumero = resultado.qualidadeNumero;
    } catch {
      avisos.push('Não foi possível ler a qualidade do Número agora. Tente de novo em instantes.');
    }
    try {
      uso = avaliarUsoKapsoMes(await lerUsoKapsoMes(canal));
    } catch {
      avisos.push('Não foi possível ler o uso da Kapso no mês agora.');
    }
  }

  const aquecimento = await lerAquecimento(supabase, contaId, qualidadeNumero, agora, avisos);
  const [enviadosHoje, enviados24h, perfil, relatorio, campanhasComAviso] = await Promise.all([
    contarEnviadosHoje(supabase, contaId, agora),
    contarTelefones24h(supabase),
    lerPerfil(supabase, contaId),
    lerRelatorio(supabase, contaId, agora),
    lerCampanhasComAviso(supabase, contaId),
  ]);

  return {
    modo,
    avisos,
    qualidadeNumero,
    limiteTier,
    enviadosHoje,
    enviados24h,
    limite24h: LIMITE_META_24H,
    uso,
    perfil,
    relatorio,
    campanhasComAviso,
    aquecimento,
  };
}

export async function salvarPerfil(contaId: string, checklist: ChecklistPerfil): Promise<void> {
  const supabase = createAdminClient();
  const { error } = await supabase
    .from('perfis_numero')
    .upsert(
      { conta_id: contaId, ...checklist, atualizado_em: new Date().toISOString() },
      { onConflict: 'conta_id' },
    );
  if (error) throw new Error(error.message);
}

/** GET /api/numero/aquecimento: só o banco, sem ler a Kapso. */
export async function lerResumoAquecimento(
  contaId: string,
  agora: Date = new Date(),
): Promise<ResumoAquecimento | null> {
  const estado = await lerEstadoAquecimento(createAdminClient(), contaId);
  return estado ? resumirAquecimento(estado, hojeEmBrasilia(agora)) : null;
}

/** Pergunta da conexão: começa a trajetória com os três sinais. */
export async function responderPerguntaConexao(
  contaId: string,
  resposta: OrigemNumero,
): Promise<{ resumo: ResumoAquecimento; motivos: string[] }> {
  const { canal } = obterCanalEModo();
  const agora = new Date();
  const { estado, deteccao } = await iniciarAquecimento({
    supabase: createAdminClient(),
    canal,
    contaId,
    resposta,
    agora,
  });
  return { resumo: resumirAquecimento(estado, hojeEmBrasilia(agora)), motivos: deteccao.motivos };
}
