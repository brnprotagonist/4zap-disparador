import { NextResponse } from 'next/server';
import { atenderPedidoWebhook } from '@/lib/webhook/processar-rota';
import { processarEventosDoWebhook } from '@/lib/webhook/servidor';

export const runtime = 'nodejs';

/**
 * POST /api/webhooks/kapso — entregas da Kapso, sem login.
 *
 * A assinatura HMAC-SHA256 do corpo bruto (cabeçalho
 * x-webhook-signature, segredo WEBHOOK_SECRET) é verificada antes de
 * qualquer processamento: assinatura ruim volta 401 e nada é gravado.
 * Cada evento é aplicado uma única vez (tabela eventos_webhook).
 */
export async function POST(request: Request) {
  const corpoBruto = await request.text();
  const resposta = await atenderPedidoWebhook({
    corpoBruto,
    assinatura: request.headers.get('x-webhook-signature'),
    nomeEvento: request.headers.get('x-webhook-event'),
    segredo: process.env.WEBHOOK_SECRET,
    processar: (eventos) => processarEventosDoWebhook(eventos),
  });
  return NextResponse.json(resposta.corpo, { status: resposta.status });
}
