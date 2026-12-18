/**
 * Processamento de um lote da fila de envio.
 *
 * Quem reivindica as linhas é o banco (`claim_envios_vencidos`, com
 * SKIP LOCKED) — aqui entram só as já reivindicadas (`enviando`).
 *
 * Uma mensagem nunca sai duas vezes: a Meta não deduplica pela chave
 * de idempotência, então só volta para `na_fila` o envio que a API
 * rejeitou de forma explícita (nada saiu). Falha ambígua depois do POST
 * vira `incerto`, para conferir pelo webhook ou à mão, sem nova
 * tentativa. Os erros 131026/131048/131049/131050 devolvidos no próprio
 * POST seguem as mesmas regras do webhook e também não voltam à fila.
 *
 * Os erros 132015/132016 (Modelo pausado ou desativado na Meta) são
 * recusa explícita: o Modelo vira `desconhecido` e o envio volta à fila
 * gastando tentativa como os outros; no teto vira `falhou` (nunca `incerto`).
 *
 * entregue/lida/respondida chegam pelo webhook depois (tarefa #9).
 */

import { ErroCanalWhatsApp, ErroEnvioIncerto, type CanalWhatsApp } from '@4zap/whatsapp';
import { IDIOMA_MODELO } from '../modelos/validacao';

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
  /**
   * Só no Modo sandbox: a Kapso não envia templates pelo número de teste,
   * então a foto e a legenda do Modelo saem como mensagem livre.
   */
  legendaModelo?: string;
}

function enviarDoEnvio(canal: CanalWhatsApp, envio: EnvioDaFila) {
  const base = { chaveIdempotencia: envio.chaveIdempotencia, destino: envio.telefoneE164 };
  if (envio.legendaModelo !== undefined) {
    return envio.imagemUrlModelo
      ? canal.enviarImagemLivre({
          ...base,
          imagemUrl: envio.imagemUrlModelo,
          legenda: envio.legendaModelo,
        })
      : canal.enviarTextoLivre({ ...base, texto: envio.legendaModelo });
  }
  return canal.enviarModelo({
    ...base,
    balao: {
      nomeModelo: envio.nomeModelo,
      idioma: IDIOMA_MODELO,
      ...(envio.imagemUrlModelo ? { imagemUrl: envio.imagemUrlModelo } : {}),
      variaveis: [] as string[],
    },
  });
}

export interface DependenciasProcessamento {
  canal: CanalWhatsApp;
  aoMarcarEnviada(envioId: string, idMensagem: string): Promise<void>;
  aoMarcarFalha(envioId: string, erro: string): Promise<void>;
  /** Volta o envio para a fila (status na_fila) com o erro registrado. */
  aoReagendar(envioId: string, erro: string): Promise<void>;
  /** O envio pode ter saído: status incerto, sem nova tentativa. */
  aoMarcarIncerto(envioId: string, erro: string): Promise<void>;
  /** Marca como cancelada quando a campanha já não está ativa. */
  aoCancelar(envioId: string): Promise<void>;
  /** 131048/131049: a Campanha pausa com o aviso. */
  aoPausarCampanha(
    contaId: string,
    campanhaId: string,
    codigoErro: number,
    aviso: string,
  ): Promise<void>;
  /** 131050: o telefone entra em "não aceitou contato". */
  aoAdicionarNaoAceitou(contaId: string, telefoneE164: string, motivo: string): Promise<void>;
  /** 131026: o número sai das listas. */
  aoRemoverNumeroDasListas(contaId: string, telefoneE164: string): Promise<void>;
  /** 132015/132016: o Modelo da campanha passa a `desconhecido` (o claim segura os demais envios). */
  aoMarcarModeloDesconhecido(contaId: string, campanhaId: string): Promise<void>;
}

/** Template is paused / Template is disabled. */
const CODIGOS_MODELO_FORA_DO_AR: readonly number[] = [132015, 132016];

export interface ResumoProcessamento {
  reclamados: number;
  enviadas: number;
  falharam: number;
  reagendadas: number;
  incertos: number;
  ignoradas: number;
}

async function aplicarRegraDoCodigo(
  deps: DependenciasProcessamento,
  envio: EnvioDaFila,
  codigo: number,
  significado: string,
): Promise<void> {
  if (codigo === 131048 || codigo === 131049) {
    await deps.aoPausarCampanha(envio.contaId, envio.campanhaId, codigo, significado);
  } else if (codigo === 131050) {
    await deps.aoAdicionarNaoAceitou(
      envio.contaId,
      envio.telefoneE164,
      'Erro 131050: a pessoa parou de receber marketing desta empresa.',
    );
  } else if (codigo === 131026) {
    await deps.aoRemoverNumeroDasListas(envio.contaId, envio.telefoneE164);
  }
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
    incertos: 0,
    ignoradas: 0,
  };

  for (const envio of envios) {
    // Campanha pausada/cancelada nunca envia (o claim já filtra; isto é
    // a segunda trava, caso ela tenha sido pausada entre o claim e aqui).
    if (envio.campanhaStatus !== 'ativa') {
      await deps.aoCancelar(envio.id);
      resumo.ignoradas += 1;
      continue;
    }

    let resultado;
    try {
      resultado = await enviarDoEnvio(deps.canal, envio);
    } catch (causa) {
      const erro = causa instanceof Error ? causa.message : 'Falha ao enviar a mensagem.';
      if (causa instanceof ErroEnvioIncerto) {
        await deps.aoMarcarIncerto(envio.id, erro);
        resumo.incertos += 1;
        continue;
      }
      const mapeado = causa instanceof ErroCanalWhatsApp ? causa.infoMapeada : undefined;
      if (mapeado !== undefined && CODIGOS_MODELO_FORA_DO_AR.includes(mapeado.codigo)) {
        await deps.aoMarcarModeloDesconhecido(envio.contaId, envio.campanhaId);
        const motivo = `Erro ${mapeado.codigo}: ${mapeado.significado}`;
        if (envio.tentativas >= MAX_TENTATIVAS_FILA) {
          await deps.aoMarcarFalha(envio.id, motivo);
          resumo.falharam += 1;
        } else {
          await deps.aoReagendar(envio.id, motivo);
          resumo.reagendadas += 1;
        }
        continue;
      }
      if (mapeado !== undefined) {
        await deps.aoMarcarFalha(envio.id, `Erro ${mapeado.codigo}: ${erro}`);
        await aplicarRegraDoCodigo(deps, envio, mapeado.codigo, mapeado.significado);
        resumo.falharam += 1;
        continue;
      }
      if (envio.tentativas >= MAX_TENTATIVAS_FILA) {
        await deps.aoMarcarFalha(envio.id, erro);
        resumo.falharam += 1;
      } else {
        await deps.aoReagendar(envio.id, erro);
        resumo.reagendadas += 1;
      }
      continue;
    }

    await deps.aoMarcarEnviada(envio.id, resultado.idMensagem);
    resumo.enviadas += 1;
  }

  return resumo;
}
