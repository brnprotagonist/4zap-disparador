import 'server-only';

import type { EventoWebhook } from '@4zap/whatsapp';
import { createAdminClient } from '@/lib/supabase/server-admin';
import { adicionarNaoAceitouContato } from '@/lib/listas/servidor';
import { classificarResposta } from '../respostas/classificador';
import {
  processarEventosWebhook,
  STATUS_EM_CONVERSA,
  statusDeOndePodeMover,
  type DependenciasWebhook,
  type EnvioDoWebhook,
  type ResumoEventoWebhook,
  type StatusEnvioBanco,
} from './processar';

/**
 * Dependências do webhook sobre o banco: o cliente administrativo
 * ignora o RLS, então toda escrita filtra por conta_id explicitamente
 * (a Conta vem do Envio casado pelo id externo ou pelo telefone).
 */

type ClienteAdmin = ReturnType<typeof createAdminClient>;

interface LinhaEnvioWebhook {
  id: string;
  conta_id: string;
  campanha_id: string;
  empresa_id: string | null;
  telefone_e164: string;
  razao_social: string;
  status: string;
  enviado_em: string | null;
  id_mensagem_externo: string | null;
}

function paraEnvio(linha: LinhaEnvioWebhook): EnvioDoWebhook {
  return {
    id: linha.id,
    contaId: linha.conta_id,
    campanhaId: linha.campanha_id,
    empresaId: linha.empresa_id,
    telefoneE164: linha.telefone_e164,
    razaoSocial: linha.razao_social,
    status: linha.status as StatusEnvioBanco,
    enviadoEm: linha.enviado_em,
    idMensagemExterno: linha.id_mensagem_externo,
  };
}

const COLUNAS_ENVIO =
  'id,conta_id,campanha_id,empresa_id,telefone_e164,razao_social,status,enviado_em,id_mensagem_externo';

async function buscarEnvioPorMensagem(
  supabase: ClienteAdmin,
  idMensagem: string,
): Promise<EnvioDoWebhook | null> {
  if (idMensagem.length === 0) return null;
  const { data, error } = await supabase
    .from('envios')
    .select(COLUNAS_ENVIO)
    .eq('id_mensagem_externo', idMensagem)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? paraEnvio(data as unknown as LinhaEnvioWebhook) : null;
}

/** Quantos Envios do telefone são lidos para decidir a Conta; sobra para qualquer histórico real. */
const LIMITE_CANDIDATOS = 50;

/**
 * Várias Contas dividem o mesmo Número, então o telefone sozinho não diz de
 * qual Conta é o evento. A ambiguidade conta Contas distintas, não Envios:
 * se todos os candidatos são de uma Conta só, vale o mais recente dela; com
 * candidatos em duas ou mais Contas, vale como "Envio não encontrado".
 * Primeiro valem os Envios ainda em conversa; sem nenhum, qualquer status
 * serve de reserva.
 */
async function buscarEnvioPorTelefone(
  supabase: ClienteAdmin,
  telefoneE164: string,
): Promise<EnvioDoWebhook | null> {
  const emConversa = await supabase
    .from('envios')
    .select(COLUNAS_ENVIO)
    .eq('telefone_e164', telefoneE164)
    .in('status', [...STATUS_EM_CONVERSA])
    .order('criado_em', { ascending: false })
    .limit(LIMITE_CANDIDATOS);
  if (emConversa.error) throw new Error(emConversa.error.message);
  if (emConversa.data && emConversa.data.length > 0) {
    return unicaContaMaisRecente(emConversa.data as unknown as LinhaEnvioWebhook[]);
  }

  const { data, error } = await supabase
    .from('envios')
    .select(COLUNAS_ENVIO)
    .eq('telefone_e164', telefoneE164)
    .order('criado_em', { ascending: false })
    .limit(LIMITE_CANDIDATOS);
  if (error) throw new Error(error.message);
  return unicaContaMaisRecente((data ?? []) as unknown as LinhaEnvioWebhook[]);
}

/** Linhas já do mais recente para o mais antigo: devolve a primeira se forem de uma Conta só. */
function unicaContaMaisRecente(linhas: LinhaEnvioWebhook[]): EnvioDoWebhook | null {
  const primeira = linhas[0];
  if (!primeira) return null;
  return linhas.every((linha) => linha.conta_id === primeira.conta_id) ? paraEnvio(primeira) : null;
}

/** Status em que um Envio ainda pode receber o id da mensagem pela reconciliação por telefone. */
const STATUS_RECONCILIA_ID = ['enviando', 'enviada', 'incerto'] as const;

/**
 * O id externo só é gravado se, entre os Envios do telefone em
 * enviando/enviada/incerto e sem id ainda, todos forem da Conta do Envio
 * escolhido (nenhuma outra Conta) e o escolhido for o único.
 */
async function idPodeSerGravado(supabase: ClienteAdmin, envio: EnvioDoWebhook): Promise<boolean> {
  const { data, error } = await supabase
    .from('envios')
    .select('id, conta_id')
    .eq('telefone_e164', envio.telefoneE164)
    .in('status', [...STATUS_RECONCILIA_ID])
    .is('id_mensagem_externo', null)
    .limit(LIMITE_CANDIDATOS);
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as Array<{ id: string; conta_id: string }>;
  return linhas.length === 1 && linhas[0]?.id === envio.id && linhas[0].conta_id === envio.contaId;
}

/** Monta as dependências do processamento do webhook sobre o Supabase. */
export function criarDependenciasWebhook(
  supabase: ClienteAdmin = createAdminClient(),
): DependenciasWebhook {
  return {
    async eventoConcluido(chaveEvento) {
      const { data, error } = await supabase
        .from('eventos_webhook')
        .select('id')
        .eq('chave_evento', chaveEvento)
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data !== null;
    },

    async registrarEvento(entrada) {
      const { error } = await supabase.from('eventos_webhook').insert({
        conta_id: entrada.contaId,
        chave_evento: entrada.chaveEvento,
        nome_evento: entrada.nomeEvento,
        tipo: entrada.tipo,
        id_mensagem: entrada.idMensagem,
        status_novo: entrada.statusNovo,
        codigo_erro: entrada.codigoErro,
        detalhe: entrada.detalhe,
      });
      // 23505 = unique_violation: uma entrega concorrente concluiu antes.
      if (error && error.code !== '23505') throw new Error(error.message);
    },

    buscarEnvioPorMensagem: (idMensagem) => buscarEnvioPorMensagem(supabase, idMensagem),
    buscarEnvioPorTelefone: (telefone) => buscarEnvioPorTelefone(supabase, telefone),

    async contaUnica() {
      const { data, error } = await supabase.from('contas').select('id').limit(2);
      if (error) throw new Error(error.message);
      return data && data.length === 1 ? (data[0]?.id as string) : null;
    },

    async atualizarStatusEnvio(envio, novoStatus, ultimoErro, enviadoEm, idMensagemExterno) {
      const valores: Record<string, unknown> = {
        status: novoStatus,
        atualizado_em: new Date().toISOString(),
      };
      if (ultimoErro !== null) valores.ultimo_erro = ultimoErro;
      if (enviadoEm !== null) valores.enviado_em = enviadoEm;
      if (idMensagemExterno !== null && (await idPodeSerGravado(supabase, envio))) {
        valores.id_mensagem_externo = idMensagemExterno;
      }
      const { error } = await supabase
        .from('envios')
        .update(valores)
        .eq('conta_id', envio.contaId)
        .eq('id', envio.id)
        .in('status', statusDeOndePodeMover(novoStatus));
      if (error) throw new Error(error.message);
    },

    async adicionarNaoAceitou(contaId, telefoneE164, motivo) {
      await adicionarNaoAceitouContato(contaId, telefoneE164, motivo);
    },

    async removerNumeroDasListas(contaId, telefoneE164) {
      const { data: empresas, error } = await supabase
        .from('empresas')
        .select('id')
        .eq('conta_id', contaId)
        .eq('celular', telefoneE164);
      if (error) throw new Error(error.message);
      const ids = (empresas ?? []).map((linha) => linha.id as string);
      if (ids.length === 0) return;
      const { error: erroRemocao } = await supabase
        .from('lista_empresas')
        .delete()
        .eq('conta_id', contaId)
        .in('empresa_id', ids);
      if (erroRemocao) throw new Error(erroRemocao.message);
    },

    async pausarCampanha(contaId, campanhaId, codigoErro, aviso) {
      const agora = new Date().toISOString();
      const { error } = await supabase
        .from('campanhas')
        .update({
          status: 'pausada',
          aviso_pausa: aviso,
          erro_pausa_codigo: codigoErro,
          pausa_em: agora,
          atualizado_em: agora,
        })
        .eq('conta_id', contaId)
        .eq('id', campanhaId)
        .in('status', ['ativa', 'pausada']);
      if (error) throw new Error(error.message);
    },

    async salvarResposta(resposta) {
      const { error } = await supabase.from('respostas').insert({
        conta_id: resposta.contaId,
        envio_id: resposta.envioId,
        campanha_id: resposta.campanhaId,
        empresa_id: resposta.empresaId,
        telefone_e164: resposta.telefoneE164,
        razao_social: resposta.razaoSocial,
        texto: resposta.texto,
        tipo_mensagem: resposta.tipoMensagem,
        id_mensagem_externo: resposta.idMensagemExterno,
        classificacao: resposta.classificacao,
        custo_ia_usd: resposta.custoIaUsd,
        recebida_em: resposta.recebidaEm,
      });
      // 23505: a Resposta já entrou numa entrega anterior que falhou depois.
      if (error && error.code !== '23505') throw new Error(error.message);
    },

    async classificar(texto) {
      return classificarResposta(texto, {
        chaveApi: process.env.OPENCODE_GO_API_KEY ?? '',
      });
    },
  };
}

/** Processa os eventos de um webhook já com a assinatura verificada. */
export async function processarEventosDoWebhook(
  eventos: readonly EventoWebhook[],
): Promise<ResumoEventoWebhook[]> {
  return processarEventosWebhook(eventos, criarDependenciasWebhook());
}
