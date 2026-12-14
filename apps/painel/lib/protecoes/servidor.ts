import 'server-only';

import type { CanalWhatsApp, InfoNumero, Qualidade } from '@4zap/whatsapp';
import type { createAdminClient } from '@/lib/supabase/server-admin';
import {
  aplicarProtecoesDeQualidade,
  type AcaoAplicadaQualidade,
  type CampanhaParaProtecao,
} from './qualidade';

// O cliente administrativo ignora o RLS: toda escrita filtra por conta_id.
type ClienteAdmin = ReturnType<typeof createAdminClient>;

interface LinhaCampanhaProtecao {
  id: string;
  conta_id: string;
  modelo_id: string;
}

async function listarCampanhasParaProtecao(
  supabase: ClienteAdmin,
  contaId: string | undefined,
): Promise<CampanhaParaProtecao[]> {
  let consulta = supabase
    .from('campanhas')
    .select('id,conta_id,modelo_id')
    .in('status', ['ativa', 'pausada']);
  if (contaId !== undefined) consulta = consulta.eq('conta_id', contaId);
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as unknown as LinhaCampanhaProtecao[];
  if (linhas.length === 0) return [];

  const { data: modelos, error: erroModelos } = await supabase
    .from('modelos')
    .select('id,conta_id,nome')
    .in('id', [...new Set(linhas.map((linha) => linha.modelo_id))]);
  if (erroModelos) throw new Error(erroModelos.message);
  const nomePorModelo = new Map(
    (modelos ?? []).map((m) => [`${m.conta_id as string}:${m.id as string}`, m.nome as string]),
  );

  return linhas.map((linha) => ({
    campanhaId: linha.id,
    contaId: linha.conta_id,
    nomeModelo: nomePorModelo.get(`${linha.conta_id}:${linha.modelo_id}`) ?? '',
  }));
}

async function marcarCampanha(
  supabase: ClienteAdmin,
  campanha: CampanhaParaProtecao,
  status: 'pausada' | 'parada',
  aviso: string,
): Promise<void> {
  const agora = new Date().toISOString();
  const { error } = await supabase
    .from('campanhas')
    .update({
      status,
      aviso_pausa: aviso,
      erro_pausa_codigo: null,
      pausa_em: agora,
      atualizado_em: agora,
    })
    .eq('conta_id', campanha.contaId)
    .eq('id', campanha.campanhaId)
    .in('status', status === 'pausada' ? ['ativa'] : ['ativa', 'pausada']);
  if (error) throw new Error(error.message);
}

async function registrarQualidade(
  supabase: ClienteAdmin,
  contaIds: readonly string[],
  qualidade: Qualidade,
): Promise<void> {
  for (const contaId of new Set(contaIds)) {
    const { error } = await supabase.rpc('registrar_qualidade_numero', {
      p_conta_id: contaId,
      p_qualidade: qualidade,
    });
    if (error) throw new Error(error.message);
  }
}

/**
 * Lê a Qualidade do Número e do Modelo de cada Campanha ativa ou pausada,
 * pausa (amarela) ou para (vermelha) e guarda a leitura do dia. Roda no
 * começo de cada rodada da fila e ao abrir a aba Número.
 */
export async function aplicarProtecoesQualidadeNoBanco(entrada: {
  canal: CanalWhatsApp;
  supabase: ClienteAdmin;
  exigirQualidadeNumero: boolean;
  contaId?: string;
  infoNumero?: InfoNumero;
}): Promise<{ qualidadeNumero: Qualidade; acoes: AcaoAplicadaQualidade[] }> {
  const { canal, supabase, contaId, infoNumero } = entrada;
  const resultado = await aplicarProtecoesDeQualidade(
    {
      lerQualidadeNumero: async () => (infoNumero ?? (await canal.lerQualidadeNumero())).qualidade,
      lerQualidadeModelo: async (nome) => (await canal.lerModelo(nome)).qualidade,
      listarCampanhas: () => listarCampanhasParaProtecao(supabase, contaId),
      aoPausar: (campanha, aviso) => marcarCampanha(supabase, campanha, 'pausada', aviso),
      aoParar: (campanha, aviso) => marcarCampanha(supabase, campanha, 'parada', aviso),
    },
    { exigirQualidadeNumero: entrada.exigirQualidadeNumero },
  );
  const contas = contaId !== undefined ? [contaId] : resultado.acoes.map((acao) => acao.contaId);
  await registrarQualidade(supabase, contas, resultado.qualidadeNumero);
  return resultado;
}

/** Telefones distintos com envio nas últimas 24 horas (migration 0008). */
export async function contarTelefones24h(supabase: ClienteAdmin): Promise<number> {
  const { data, error } = await supabase.rpc('contar_telefones_24h');
  if (error) throw new Error(error.message);
  return typeof data === 'number' ? data : Number(data ?? 0);
}
