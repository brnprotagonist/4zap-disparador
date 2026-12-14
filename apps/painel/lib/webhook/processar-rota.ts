/**
 * Porta HTTP do webhook da Kapso: verifica a assinatura HMAC sobre o
 * corpo bruto (401 em assinatura ruim, sem processar nada) e só então
 * converte e processa os eventos. A conversão e a verificação moram no
 * pacote @4zap/whatsapp; aqui entra só o embrulho da rota, testável.
 *
 * O cabeçalho x-webhook-event fica fora da assinatura: o tipo de cada
 * evento vem do corpo (message.kapso.direction e .status), e o cabeçalho
 * só preenche o evento cujo corpo não diz o tipo.
 */

import {
  ErroAssinaturaWebhookInvalida,
  ErroCanalWhatsApp,
  lerEventosWebhookKapso,
  type EventoWebhook,
} from '@4zap/whatsapp';
import type { ResumoEventoWebhook } from './processar';

export interface RespostaWebhook {
  status: number;
  corpo: { ok: boolean; erro?: string; processados?: number; duplicados?: number };
}

function lerEventos(
  corpoBruto: string,
  assinatura: string | null,
  segredo: string,
  nomeEvento: string | null,
): EventoWebhook[] {
  const doCorpo = lerEventosWebhookKapso({ corpoBruto, assinatura, segredo });
  if (!nomeEvento || doCorpo.every((evento) => evento.tipo !== 'desconhecido')) return doCorpo;
  const doCabecalho = lerEventosWebhookKapso({ corpoBruto, assinatura, segredo, nomeEvento });
  return doCorpo.map((evento, i) =>
    evento.tipo === 'desconhecido' ? (doCabecalho[i] ?? evento) : evento,
  );
}

/** Atende um pedido do webhook: assinatura primeiro, processamento depois. */
export async function atenderPedidoWebhook(entrada: {
  corpoBruto: string;
  assinatura: string | null;
  nomeEvento: string | null;
  segredo: string | undefined;
  processar: (eventos: EventoWebhook[]) => Promise<ResumoEventoWebhook[]>;
}): Promise<RespostaWebhook> {
  if (!entrada.segredo) {
    return {
      status: 503,
      corpo: {
        ok: false,
        erro: 'Webhook não configurado: defina WEBHOOK_SECRET no painel (e o mesmo segredo na Kapso).',
      },
    };
  }

  let eventos: EventoWebhook[];
  try {
    eventos = lerEventos(
      entrada.corpoBruto,
      entrada.assinatura,
      entrada.segredo,
      entrada.nomeEvento,
    );
  } catch (causa) {
    if (causa instanceof ErroAssinaturaWebhookInvalida) {
      return { status: 401, corpo: { ok: false, erro: 'Assinatura do webhook inválida.' } };
    }
    if (causa instanceof ErroCanalWhatsApp) {
      return { status: 400, corpo: { ok: false, erro: causa.message } };
    }
    throw causa;
  }

  const resumos = await entrada.processar(eventos);
  return {
    status: 200,
    corpo: {
      ok: true,
      processados: resumos.filter((r) => !r.duplicado && !r.ignorado).length,
      duplicados: resumos.filter((r) => r.duplicado).length,
    },
  };
}
