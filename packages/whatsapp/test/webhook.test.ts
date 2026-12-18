import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ErroAssinaturaWebhookInvalida,
  lerEventosWebhookKapso,
  verificarAssinaturaWebhookKapso,
} from '../src/index.js';
import webhookEntregue from './fixtures/webhook-entregue.json' with { type: 'json' };
import webhookFalhou from './fixtures/webhook-falhou-131050.json' with { type: 'json' };
import webhookRecebido from './fixtures/webhook-recebido.json' with { type: 'json' };

const SEGREDO = 'segredo-do-webhook-de-teste';

function assinar(corpoBruto: string): string {
  return createHmac('sha256', SEGREDO).update(corpoBruto).digest('hex');
}

function ler(corpo: unknown, nomeEvento?: string) {
  const corpoBruto = JSON.stringify(corpo);
  return lerEventosWebhookKapso({
    corpoBruto,
    assinatura: assinar(corpoBruto),
    segredo: SEGREDO,
    ...(nomeEvento !== undefined ? { nomeEvento } : {}),
  });
}

describe('verificarAssinaturaWebhookKapso', () => {
  it('aceita a assinatura HMAC-SHA256 do corpo bruto', () => {
    const corpoBruto = JSON.stringify(webhookRecebido);
    expect(verificarAssinaturaWebhookKapso(corpoBruto, assinar(corpoBruto), SEGREDO)).toBe(true);
  });

  it('rejeita assinatura errada, curta ou ausente sem lançar', () => {
    const corpoBruto = JSON.stringify(webhookRecebido);
    expect(verificarAssinaturaWebhookKapso(corpoBruto, 'assinatura-falsa', SEGREDO)).toBe(false);
    expect(verificarAssinaturaWebhookKapso(corpoBruto, undefined, SEGREDO)).toBe(false);
    expect(verificarAssinaturaWebhookKapso(corpoBruto, null, SEGREDO)).toBe(false);
  });
});

describe('lerEventosWebhookKapso', () => {
  it('converte mensagem recebida em Resposta própria', () => {
    const [evento] = ler(webhookRecebido, 'whatsapp.message.received');
    expect(evento).toMatchObject({
      tipo: 'mensagemRecebida',
      idMensagem: 'wamid.123',
      de: '5511999998888',
      texto: 'sair',
      tipoMensagem: 'text',
    });
  });

  it('converte entrega em status próprio, inferindo o nome do evento', () => {
    const [evento] = ler(webhookEntregue);
    expect(evento).toMatchObject({
      tipo: 'statusMensagem',
      idMensagem: 'wamid.456',
      status: 'entregue',
      destino: '5511999998888',
    });
  });

  it('converte falha com erro mapeado 131050', () => {
    const [evento] = ler(webhookFalhou, 'whatsapp.message.failed');
    expect(evento?.tipo).toBe('erroMensagem');
    if (evento?.tipo !== 'erroMensagem') throw new Error('esperava erroMensagem');
    expect(evento.erro.codigo).toBe(131050);
    expect(evento.erro.infoMapeada?.pausarCampanha).toBe(false);
    expect(evento.erro.infoMapeada?.significado).toMatch(/parou de receber/);
  });

  it('lança erro próprio para assinatura inválida e não entrega evento', () => {
    const corpoBruto = JSON.stringify(webhookRecebido);
    expect(() =>
      lerEventosWebhookKapso({
        corpoBruto,
        assinatura: 'assinatura-falsa',
        segredo: SEGREDO,
        nomeEvento: 'whatsapp.message.received',
      }),
    ).toThrow(ErroAssinaturaWebhookInvalida);
    expect(() =>
      lerEventosWebhookKapso({
        corpoBruto,
        assinatura: undefined,
        segredo: SEGREDO,
      }),
    ).toThrow(ErroAssinaturaWebhookInvalida);
  });
});
