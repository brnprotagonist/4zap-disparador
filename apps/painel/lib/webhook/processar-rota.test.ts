import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { EventoWebhook } from '@4zap/whatsapp';
import { atenderPedidoWebhook } from './processar-rota';
import type { ResumoEventoWebhook } from './processar';
import recebido from './test/fixtures/webhook-recebido.json' with { type: 'json' };

const SEGREDO = 'segredo-do-webhook-de-teste';
const resumoOk: ResumoEventoWebhook = {
  duplicado: false,
  ignorado: false,
  statusAtualizado: 'respondida',
  codigoErroAplicado: null,
  respostaSalva: true,
  entrouNaoAceitou: false,
  numeroSaiuDaLista: false,
  campanhaPausada: false,
};

function assinar(corpoBruto: string): string {
  return createHmac('sha256', SEGREDO).update(corpoBruto).digest('hex');
}

describe('atenderPedidoWebhook', () => {
  it('rejeita assinatura ruim com 401 e não processa nada', async () => {
    const processar = vi.fn(async (eventos: EventoWebhook[]) => {
      void eventos;
      return [resumoOk];
    });
    const corpoBruto = JSON.stringify(recebido);
    const resposta = await atenderPedidoWebhook({
      corpoBruto,
      assinatura: 'assinatura-falsa',
      nomeEvento: 'whatsapp.message.received',
      segredo: SEGREDO,
      processar,
    });
    expect(resposta.status).toBe(401);
    expect(processar).not.toHaveBeenCalled();
  });

  it('com a assinatura certa, converte o evento gravado e processa', async () => {
    const processar = vi.fn(async (eventosRecebidos: EventoWebhook[]) => {
      void eventosRecebidos;
      return [resumoOk];
    });
    const corpoBruto = JSON.stringify(recebido);
    const resposta = await atenderPedidoWebhook({
      corpoBruto,
      assinatura: assinar(corpoBruto),
      nomeEvento: 'whatsapp.message.received',
      segredo: SEGREDO,
      processar,
    });
    expect(resposta.status).toBe(200);
    expect(resposta.corpo.processados).toBe(1);
    const eventos = processar.mock.calls[0]?.[0] as EventoWebhook[];
    expect(eventos[0]).toMatchObject({ tipo: 'mensagemRecebida', texto: 'sair' });
  });

  it('sem WEBHOOK_SECRET configurado, recusa com 503', async () => {
    const processar = vi.fn(async (eventosRecebidos: EventoWebhook[]) => {
      void eventosRecebidos;
      return [resumoOk];
    });
    const resposta = await atenderPedidoWebhook({
      corpoBruto: '{}',
      assinatura: 'qualquer',
      nomeEvento: null,
      segredo: undefined,
      processar,
    });
    expect(resposta.status).toBe(503);
    expect(processar).not.toHaveBeenCalled();
  });

  it('o tipo vem do corpo; o cabeçalho só vale para corpo sem o bloco kapso', async () => {
    const processar = vi.fn(async (eventosRecebidos: EventoWebhook[]) =>
      eventosRecebidos.map(() => resumoOk),
    );
    const semKapso = {
      ...recebido,
      message: { ...recebido.message, kapso: undefined },
    };
    for (const [corpo, cabecalho, tipo] of [
      [recebido, 'whatsapp.message.delivered', 'mensagemRecebida'],
      [semKapso, 'whatsapp.message.received', 'mensagemRecebida'],
      [semKapso, null, 'desconhecido'],
    ] as const) {
      const corpoBruto = JSON.stringify(corpo);
      await atenderPedidoWebhook({
        corpoBruto,
        assinatura: assinar(corpoBruto),
        nomeEvento: cabecalho,
        segredo: SEGREDO,
        processar,
      });
      const eventos = processar.mock.lastCall?.[0] as EventoWebhook[];
      expect(eventos[0]?.tipo).toBe(tipo);
    }
  });
});
