/**
 * Leitor de webhooks da Kapso.
 *
 * A Kapso assina cada entrega com HMAC-SHA256 (hex) do corpo bruto,
 * usando o segredo do webhook, e envia no cabeçalho
 * `X-Webhook-Signature`; o nome do evento vai em `X-Webhook-Event`.
 * Este módulo verifica a assinatura sobre os bytes recebidos e
 * converte os eventos (status, erro e mensagem recebida) para tipos
 * próprios do 4zap. Assinatura ruim nunca vira evento.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import type { StatusEnvio } from './canal.js';
import {
  ErroAssinaturaWebhookInvalida,
  ErroCanalWhatsApp,
  mapearCodigoErro,
  type InfoErroMapeado,
} from './erros.js';

/** Erro de uma mensagem, já traduzido quando o código é mapeado. */
export interface ErroMensagemWebhook {
  codigo?: number;
  titulo?: string;
  mensagem?: string;
  infoMapeada?: InfoErroMapeado;
}

/** Evento próprio convertido de um webhook da Kapso. */
export type EventoWebhook =
  | {
      tipo: 'mensagemRecebida';
      nomeEvento: string;
      idMensagem: string;
      de?: string;
      texto?: string;
      tipoMensagem?: string;
      timestamp?: string;
    }
  | {
      tipo: 'statusMensagem';
      nomeEvento: string;
      idMensagem: string;
      status: StatusEnvio;
      destino?: string;
      erro?: ErroMensagemWebhook;
    }
  | {
      tipo: 'erroMensagem';
      nomeEvento: string;
      idMensagem: string;
      destino?: string;
      erro: ErroMensagemWebhook;
    }
  | { tipo: 'desconhecido'; nomeEvento: string };

function ehRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function textoDe(valor: unknown): string | undefined {
  return typeof valor === 'string' && valor.length > 0 ? valor : undefined;
}

function numeroDe(valor: unknown): number | undefined {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : undefined;
}

/**
 * Verifica a assinatura HMAC-SHA256 da Kapso sobre o corpo bruto.
 * Comparação em tempo constante; assinatura ausente ou de tamanho
 * diferente devolve `false` sem lançar.
 */
export function verificarAssinaturaWebhookKapso(
  corpoBruto: string | Uint8Array,
  assinatura: string | null | undefined,
  segredo: string,
): boolean {
  if (assinatura === undefined || assinatura === null || assinatura.length === 0) {
    return false;
  }
  if (segredo.length === 0) return false;
  const esperado = createHmac('sha256', segredo).update(corpoBruto).digest('hex');
  const a = Buffer.from(esperado, 'utf8');
  const b = Buffer.from(assinatura, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function erroDoPayload(mensagem: Record<string, unknown>): ErroMensagemWebhook | undefined {
  const kapso = ehRegistro(mensagem.kapso) ? mensagem.kapso : undefined;
  const statuses = kapso !== undefined && Array.isArray(kapso.statuses) ? kapso.statuses : [];
  for (let i = statuses.length - 1; i >= 0; i -= 1) {
    const item = statuses[i];
    if (!ehRegistro(item) || !Array.isArray(item.errors) || item.errors.length === 0) continue;
    const primeiro = item.errors[0];
    if (!ehRegistro(primeiro)) continue;
    const codigo = numeroDe(primeiro.code);
    const titulo = textoDe(primeiro.title);
    const mensagemErro = textoDe(primeiro.message);
    const infoMapeada = codigo !== undefined ? mapearCodigoErro(codigo) : undefined;
    return {
      ...(codigo !== undefined ? { codigo } : {}),
      ...(titulo !== undefined ? { titulo } : {}),
      ...(mensagemErro !== undefined ? { mensagem: mensagemErro } : {}),
      ...(infoMapeada !== undefined ? { infoMapeada } : {}),
    };
  }
  if (ehRegistro(mensagem.error)) {
    const codigo = numeroDe(mensagem.error.code);
    const mensagemErro = textoDe(mensagem.error.message);
    const infoMapeada = codigo !== undefined ? mapearCodigoErro(codigo) : undefined;
    return {
      ...(codigo !== undefined ? { codigo } : {}),
      ...(mensagemErro !== undefined ? { mensagem: mensagemErro } : {}),
      ...(infoMapeada !== undefined ? { infoMapeada } : {}),
    };
  }
  return undefined;
}

function statusDoPayload(
  nomeEvento: string,
  mensagem: Record<string, unknown>,
): string | undefined {
  const kapso = ehRegistro(mensagem.kapso) ? mensagem.kapso : undefined;
  const bruto = textoDe(kapso?.status) ?? textoDe(mensagem.status) ?? nomeEvento.split('.').pop();
  switch (bruto) {
    case 'sent':
      return 'enviado';
    case 'delivered':
      return 'entregue';
    case 'read':
      return 'lido';
    case 'failed':
    case 'not_sent':
      return 'falhou';
    case 'received':
      return 'enviado';
    default:
      return undefined;
  }
}

function converterEvento(nomeEvento: string, corpo: unknown): EventoWebhook {
  if (!ehRegistro(corpo) || !ehRegistro(corpo.message)) {
    return { tipo: 'desconhecido', nomeEvento };
  }
  const mensagem = corpo.message;
  const conversa = ehRegistro(corpo.conversation) ? corpo.conversation : undefined;
  const kapso = ehRegistro(mensagem.kapso) ? mensagem.kapso : undefined;
  const idMensagem = textoDe(mensagem.id) ?? '';
  const destino = textoDe(mensagem.to) ?? textoDe(conversa?.phone_number);

  if (nomeEvento.endsWith('.received') || kapso?.direction === 'inbound') {
    const textoBruto = ehRegistro(mensagem.text) ? textoDe(mensagem.text.body) : undefined;
    const de = textoDe(mensagem.from);
    const tipoMensagem = textoDe(mensagem.type);
    const timestamp = textoDe(mensagem.timestamp);
    return {
      tipo: 'mensagemRecebida',
      nomeEvento,
      idMensagem,
      ...(de !== undefined ? { de } : {}),
      ...(textoBruto !== undefined ? { texto: textoBruto } : {}),
      ...(tipoMensagem !== undefined ? { tipoMensagem } : {}),
      ...(timestamp !== undefined ? { timestamp } : {}),
    };
  }

  const erro = erroDoPayload(mensagem);
  const status = statusDoPayload(nomeEvento, mensagem) as StatusEnvio | undefined;
  if (status === 'falhou') {
    return {
      tipo: 'erroMensagem',
      nomeEvento,
      idMensagem,
      ...(destino !== undefined ? { destino } : {}),
      erro: erro ?? {},
    };
  }
  if (status !== undefined) {
    return {
      tipo: 'statusMensagem',
      nomeEvento,
      idMensagem,
      status,
      ...(destino !== undefined ? { destino } : {}),
      ...(erro !== undefined ? { erro } : {}),
    };
  }
  return { tipo: 'desconhecido', nomeEvento };
}

function inferirNomeEvento(corpo: unknown): string {
  if (ehRegistro(corpo) && ehRegistro(corpo.message) && ehRegistro(corpo.message.kapso)) {
    const status = textoDe(corpo.message.kapso.status);
    if (status !== undefined) return `whatsapp.message.${status}`;
  }
  return 'whatsapp.message.desconhecido';
}

/**
 * Verifica a assinatura e converte o corpo bruto em eventos próprios.
 * Lança `ErroAssinaturaWebhookInvalida` quando a assinatura não bate.
 * Corpos em lote (`batch: true` com `data`) viram um evento por item.
 */
export function lerEventosWebhookKapso(entrada: {
  corpoBruto: string | Uint8Array;
  assinatura: string | null | undefined;
  segredo: string;
  nomeEvento?: string;
}): EventoWebhook[] {
  if (!verificarAssinaturaWebhookKapso(entrada.corpoBruto, entrada.assinatura, entrada.segredo)) {
    throw new ErroAssinaturaWebhookInvalida();
  }
  const texto =
    typeof entrada.corpoBruto === 'string'
      ? entrada.corpoBruto
      : new TextDecoder().decode(entrada.corpoBruto);
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto) as unknown;
  } catch (causa) {
    throw new ErroCanalWhatsApp('Corpo do webhook não é JSON válido.', { causa });
  }
  const nomeEvento = entrada.nomeEvento ?? inferirNomeEvento(corpo);
  if (ehRegistro(corpo) && corpo.batch === true && Array.isArray(corpo.data)) {
    return corpo.data.map((item) => converterEvento(nomeEvento, item));
  }
  return [converterEvento(nomeEvento, corpo)];
}
