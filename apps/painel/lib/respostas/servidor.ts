import 'server-only';

import { MENSAGEM_CONTA_BLOQUEADA, type SituacaoConta } from '../conta/acesso';
import { telefonesEmNaoAceitouContato } from '../listas/impedimentos';
import { createAdminClient } from '@/lib/supabase/server-admin';
import type { AvisoPausaCampanha, RespostaGuardada } from './tipos';

/**
 * Leitura da aba Respostas: caixa de entrada só de leitura, sempre
 * filtrando por conta_id (o cliente administrativo ignora o RLS).
 * Nenhuma função aqui envia mensagem: o painel nunca responde texto livre.
 */

interface LinhaResposta {
  id: string;
  envio_id: string | null;
  campanha_id: string | null;
  telefone_e164: string;
  razao_social: string;
  texto: string;
  tipo_mensagem: string;
  classificacao: string | null;
  custo_ia_usd: number | string | null;
  recebida_em: string;
  lida_em: string | null;
}

interface LinhaEnvioDaResposta {
  id: string;
  campanha_id: string;
  enviado_em: string | null;
}

interface LinhaCampanhaDaResposta {
  id: string;
  nome: string;
  modelo_id: string;
}

interface LinhaModeloDaResposta {
  id: string;
  nome: string;
  legenda: string;
}

/**
 * Respostas da Conta, da mais recente para a mais antiga, com a Campanha, o
 * Modelo enviado, o horário do Envio e se o telefone está bloqueado.
 */
export async function listarRespostasDaConta(
  contaId: string,
  limite = 100,
): Promise<RespostaGuardada[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('respostas')
    .select(
      'id,envio_id,campanha_id,telefone_e164,razao_social,texto,tipo_mensagem,classificacao,custo_ia_usd,recebida_em,lida_em',
    )
    .eq('conta_id', contaId)
    .order('recebida_em', { ascending: false })
    .limit(limite);
  if (error || !data) {
    throw new Error(error?.message ?? 'Não foi possível listar as respostas.');
  }

  const linhas = data as unknown as LinhaResposta[];
  if (linhas.length === 0) return [];

  const envioIds = [
    ...new Set(linhas.map((linha) => linha.envio_id).filter((id): id is string => id !== null)),
  ];
  const [{ data: envios, error: erroEnvios }, bloqueadas] = await Promise.all([
    envioIds.length > 0
      ? supabase
          .from('envios')
          .select('id,campanha_id,enviado_em')
          .eq('conta_id', contaId)
          .in('id', envioIds)
      : Promise.resolve({ data: [], error: null }),
    telefonesEmNaoAceitouContato(
      supabase,
      contaId,
      linhas.map((linha) => linha.telefone_e164),
    ),
  ]);
  if (erroEnvios) throw new Error(erroEnvios.message);

  const envioPorId = new Map<string, LinhaEnvioDaResposta>();
  for (const envio of (envios ?? []) as unknown as LinhaEnvioDaResposta[]) {
    envioPorId.set(envio.id, envio);
  }

  const campanhaIds = [
    ...new Set(
      linhas
        .flatMap((linha) => [
          linha.campanha_id,
          linha.envio_id !== null ? (envioPorId.get(linha.envio_id)?.campanha_id ?? null) : null,
        ])
        .filter((id): id is string => id !== null),
    ),
  ];
  const campanhaPorId = new Map<string, LinhaCampanhaDaResposta>();
  if (campanhaIds.length > 0) {
    const { data: campanhas, error: erroCampanhas } = await supabase
      .from('campanhas')
      .select('id,nome,modelo_id')
      .eq('conta_id', contaId)
      .in('id', campanhaIds);
    if (erroCampanhas) throw new Error(erroCampanhas.message);
    for (const campanha of (campanhas ?? []) as unknown as LinhaCampanhaDaResposta[]) {
      campanhaPorId.set(campanha.id, campanha);
    }
  }

  const modeloIds = [
    ...new Set([...campanhaPorId.values()].map((campanha) => campanha.modelo_id).filter(Boolean)),
  ];
  const modeloPorId = new Map<string, LinhaModeloDaResposta>();
  if (modeloIds.length > 0) {
    const { data: modelos, error: erroModelos } = await supabase
      .from('modelos')
      .select('id,nome,legenda')
      .eq('conta_id', contaId)
      .in('id', modeloIds);
    if (erroModelos) throw new Error(erroModelos.message);
    for (const modelo of (modelos ?? []) as unknown as LinhaModeloDaResposta[]) {
      modeloPorId.set(modelo.id, modelo);
    }
  }

  return linhas.map((linha) => {
    const envio = linha.envio_id !== null ? envioPorId.get(linha.envio_id) : undefined;
    const campanhaId = linha.campanha_id ?? envio?.campanha_id ?? null;
    const campanha = campanhaId !== null ? campanhaPorId.get(campanhaId) : undefined;
    const modelo = campanha ? modeloPorId.get(campanha.modelo_id) : undefined;
    return {
      id: linha.id,
      telefoneE164: linha.telefone_e164,
      razaoSocial: linha.razao_social,
      texto: linha.texto,
      tipoMensagem: linha.tipo_mensagem,
      nomeCampanha: campanha?.nome ?? null,
      classificacao: (linha.classificacao as RespostaGuardada['classificacao']) ?? null,
      custoIaUsd: linha.custo_ia_usd !== null ? Number(linha.custo_ia_usd) : null,
      recebidaEm: linha.recebida_em,
      lidaEm: linha.lida_em ?? null,
      campanha: campanha?.nome ?? null,
      mensagem: modelo?.nome ?? null,
      mensagemEnviada: modelo?.legenda ?? null,
      enviadaEm: envio?.enviado_em ?? null,
      bloqueada: bloqueadas.has(linha.telefone_e164),
    };
  });
}

/**
 * Marca como lidas as Respostas da Conta informadas que ainda estão novas.
 * O UPDATE filtra conta_id e lida_em nulo; devolve quantas realmente mudaram.
 */
export async function marcarRespostasLidas(
  contaId: string,
  respostaIds: readonly string[],
): Promise<number> {
  const ids = [...new Set(respostaIds)];
  if (ids.length === 0) return 0;
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('respostas')
    .update({ lida_em: new Date().toISOString() })
    .eq('conta_id', contaId)
    .in('id', ids)
    .is('lida_em', null)
    .select('id');
  if (error) throw new Error(error.message);
  return data?.length ?? 0;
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
