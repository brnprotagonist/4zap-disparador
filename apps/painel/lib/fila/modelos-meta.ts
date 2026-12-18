/**
 * Status dos Modelos na Meta durante o processamento da fila.
 *
 * Um Modelo pausado ou desativado na Meta (erros 132015/132016) deixa de
 * valer sem ninguém abrir a aba Modelos, então a fila cuida de duas coisas:
 * marca o Modelo `desconhecido` quando o envio é recusado por isso e relê
 * o status dos Modelos de campanhas ativas, no máximo uma vez a cada
 * 15 minutos por Modelo (`modelos.atualizado_em` guarda a hora da última
 * leitura). Com o Modelo fora de `aprovado`, o claim segura os envios.
 */

import type { CanalWhatsApp, ModoCanal } from '@4zap/whatsapp';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  gravarMudancaModelo,
  lerMudancaDoModelo,
  modelosParaAtualizar,
} from '../modelos/atualizacao';
import type { ModeloGuardado } from '../modelos/tipos';

export const INTERVALO_RELEITURA_MINUTOS = 15;

interface LinhaModelo {
  id: string;
  conta_id: string;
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

function mensagemDe(causa: unknown): string {
  return causa instanceof Error ? causa.message : 'erro desconhecido';
}

/** Marca como `desconhecido` o Modelo da campanha (que a Meta pausou ou desativou). */
export async function marcarModeloDaCampanhaDesconhecido(
  supabase: SupabaseClient,
  contaId: string,
  campanhaId: string,
  agora: Date = new Date(),
): Promise<void> {
  const { data, error } = await supabase
    .from('campanhas')
    .select('modelo_id')
    .eq('conta_id', contaId)
    .eq('id', campanhaId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const modeloId = (data as { modelo_id?: unknown } | null)?.modelo_id;
  if (typeof modeloId !== 'string') return;
  const { error: erroGravacao } = await supabase
    .from('modelos')
    .update({ status: 'desconhecido', atualizado_em: agora.toISOString() })
    .eq('conta_id', contaId)
    .eq('id', modeloId);
  if (erroGravacao) throw new Error(erroGravacao.message);
}

export interface EntradaReleitura {
  supabase: SupabaseClient;
  canal: CanalWhatsApp;
  modo: ModoCanal;
  agora: Date;
  /** Recebe a mensagem de cada falha (sem segredo); por padrão vai para o console. */
  registrarErro?: (mensagem: string) => void;
}

/**
 * Relê na Meta os Modelos de campanhas `ativa` lidos há mais de 15 minutos.
 * Nunca lança: falha da Meta ou do banco é registrada e o status gravado não
 * muda; a fila segue para o claim.
 */
export async function relerModelosDasCampanhasAtivas(entrada: EntradaReleitura): Promise<void> {
  const { supabase, canal, modo, agora } = entrada;
  const registrar =
    entrada.registrarErro ?? ((mensagem: string) => console.error(`[fila] ${mensagem}`));
  if (modo === 'sandbox') return;

  try {
    const { data: campanhas, error } = await supabase
      .from('campanhas')
      .select('modelo_id')
      .eq('status', 'ativa');
    if (error) throw new Error(error.message);
    const ids = [
      ...new Set(((campanhas ?? []) as Array<{ modelo_id: string }>).map((c) => c.modelo_id)),
    ];
    if (ids.length === 0) return;

    const limite = new Date(agora.getTime() - INTERVALO_RELEITURA_MINUTOS * 60_000);
    const { data: linhas, error: erroModelos } = await supabase
      .from('modelos')
      .select(
        'id, conta_id, nome, categoria, categoria_aprovada, status, simulado, imagem_url, legenda, balao_2, balao_3, criado_em',
      )
      .in('id', ids)
      .lte('atualizado_em', limite.toISOString());
    if (erroModelos) throw new Error(erroModelos.message);

    const contaDoModelo = new Map<string, string>();
    const modelos: ModeloGuardado[] = ((linhas ?? []) as LinhaModelo[]).map((linha) => {
      contaDoModelo.set(linha.id, linha.conta_id);
      return {
        id: linha.id,
        nome: linha.nome,
        categoria: linha.categoria === 'utilidade' ? 'utilidade' : 'marketing',
        categoriaAprovada:
          (linha.categoria_aprovada as ModeloGuardado['categoriaAprovada']) ?? null,
        status: linha.status as ModeloGuardado['status'],
        simulado: linha.simulado,
        imagemUrl: linha.imagem_url,
        legenda: linha.legenda,
        balao2: linha.balao_2,
        balao3: linha.balao_3,
        criadoEm: linha.criado_em,
      };
    });

    for (const modelo of modelosParaAtualizar(modelos)) {
      const contaId = contaDoModelo.get(modelo.id) ?? '';
      try {
        const mudanca = await lerMudancaDoModelo(canal, modelo);
        if (mudanca !== null) {
          await gravarMudancaModelo(supabase, contaId, modelo.id, mudanca, agora);
          continue;
        }
      } catch (causa) {
        registrar(`Releitura do Modelo ${modelo.id} falhou: ${mensagemDe(causa)}`);
      }
      // Sem mudança ou com falha, grava só a hora da tentativa (o status não muda):
      // ela segura as próximas por 15 minutos, inclusive com a Meta fora do ar.
      try {
        const { error: erroHora } = await supabase
          .from('modelos')
          .update({ atualizado_em: agora.toISOString() })
          .eq('conta_id', contaId)
          .eq('id', modelo.id);
        if (erroHora) throw new Error(erroHora.message);
      } catch (causa) {
        registrar(`Hora da releitura do Modelo ${modelo.id} não gravada: ${mensagemDe(causa)}`);
      }
    }
  } catch (causa) {
    registrar(`Releitura dos Modelos das campanhas ativas falhou: ${mensagemDe(causa)}`);
  }
}
