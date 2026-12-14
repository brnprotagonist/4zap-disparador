/**
 * Processamento de um lote da fila de envio.
 *
 * Quem reivindica as linhas é o banco (`claim_envios_vencidos`, com
 * SKIP LOCKED) — aqui entram só as já reivindicadas (`enviando`). A
 * idempotência é do canal: a chave de cada envio vai para a loja do
 * banco, então uma nova tentativa depois de uma queda do processo
 * devolve o resultado guardado em vez de enviar de novo. Uma linha em
 * `enviando` nunca é reenviada sem essa prova.
 *
 * entregue/lida/respondida chegam pelo webhook depois (tarefa #9);
 * aqui só saem `enviada`, `falhou` (após o teto de tentativas) ou volta
 * para `na_fila` para a próxima rodada.
 */

import type { CanalWhatsApp } from '@4zap/whatsapp';
import { IDIOMA_MODELO } from '../modelos/validacao';
import { limitarLote24h } from '../protecoes/limite-24h';

export const MAX_TENTATIVAS_FILA = 3;

export interface EnvioDaFila {
  id: string;
  contaId: string;
  campanhaId: string;
  /** Status da campanha no momento da reivindicação. */
  campanhaStatus: string;
  telefoneE164: string;
  chaveIdempotencia: string;
  /** Tentativa atual (o claim já incrementou no banco). */
  tentativas: number;
  nomeModelo: string;
  imagemUrlModelo: string | null;
}

export interface DependenciasProcessamento {
  canal: CanalWhatsApp;
  aoMarcarEnviada(envioId: string, idMensagem: string): Promise<void>;
  aoMarcarFalha(envioId: string, erro: string): Promise<void>;
  /** Volta o envio para a fila (status na_fila) com o erro registrado. */
  aoReagendar(envioId: string, erro: string): Promise<void>;
  /** Marca como cancelada quando a campanha já não está ativa. */
  aoCancelar(envioId: string): Promise<void>;
  /**
   * Telefones distintos já enviados nas últimas 24h (teto da Meta de
   * 250 empresas diferentes/24h). O lote é cortado pelo restante; o que
   * passa do teto volta para a fila pela mesma `aoReagendar`.
   */
  telefonesDistintosUltimas24h?: readonly string[];
  limiteDiario24h?: number;
}

export interface ResumoProcessamento {
  reclamados: number;
  enviadas: number;
  falharam: number;
  reagendadas: number;
  ignoradas: number;
  /** Voltaram para a fila sem sair: teto de 250 empresas distintas/24h. */
  adiadasLimite24h: number;
}

export async function processarLote(
  envios: readonly EnvioDaFila[],
  deps: DependenciasProcessamento,
): Promise<ResumoProcessamento> {
  const resumo: ResumoProcessamento = {
    reclamados: envios.length,
    enviadas: 0,
    falharam: 0,
    reagendadas: 0,
    ignoradas: 0,
    adiadasLimite24h: 0,
  };

  // Segunda trava do teto de 250 empresas distintas em 24h (a primeira é
  // o SQL da migração 0008): o que passa do restante nem tenta sair e
  // volta para a fila para a próxima rodada.
  const { aceitos, adiados } = limitarLote24h(envios, {
    telefonesJaEnviados: deps.telefonesDistintosUltimas24h ?? [],
    ...(deps.limiteDiario24h !== undefined ? { limite: deps.limiteDiario24h } : {}),
  });
  for (const envio of adiados) {
    await deps.aoReagendar(
      envio.id,
      'Limite da Meta de 250 empresas diferentes em 24 horas: envio adiado para a próxima rodada da fila.',
    );
    resumo.adiadasLimite24h += 1;
  }

  for (const envio of aceitos) {
    // Campanha pausada/cancelada nunca envia (o claim já filtra; isto é
    // a segunda trava, caso ela tenha sido pausada entre o claim e aqui).
    if (envio.campanhaStatus !== 'ativa') {
      await deps.aoCancelar(envio.id);
      resumo.ignoradas += 1;
      continue;
    }

    const balao = {
      nomeModelo: envio.nomeModelo,
      idioma: IDIOMA_MODELO,
      ...(envio.imagemUrlModelo ? { imagemUrl: envio.imagemUrlModelo } : {}),
      variaveis: [] as string[],
    };

    let resultado;
    try {
      resultado = await deps.canal.enviarModelo({
        chaveIdempotencia: envio.chaveIdempotencia,
        destino: envio.telefoneE164,
        balao,
      });
    } catch (causa) {
      const erro = causa instanceof Error ? causa.message : 'Falha ao enviar a mensagem.';
      if (envio.tentativas >= MAX_TENTATIVAS_FILA) {
        await deps.aoMarcarFalha(envio.id, erro);
        resumo.falharam += 1;
      } else {
        await deps.aoReagendar(envio.id, erro);
        resumo.reagendadas += 1;
      }
      continue;
    }

    // Se o processo cair depois do envio e antes desta gravação, a
    // próxima rodada encontra a chave na loja do canal e não envia de
    // novo: só marca a linha como enviada. Um erro aqui propaga de
    // propósito — é a queda simulada que o teste exercita.
    await deps.aoMarcarEnviada(envio.id, resultado.idMensagem);
    resumo.enviadas += 1;
  }

  return resumo;
}
