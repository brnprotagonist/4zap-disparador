import { NextResponse } from 'next/server';
import { CABECALHO_SEGREDO_FILA, atenderPedidoFila } from '@/lib/fila/processar-rota';
import { processarFilaPendente } from '@/lib/fila/servidor';

export const runtime = 'nodejs';

/**
 * POST /api/fila/processar — chamado pelo pg_cron a cada minuto com o
 * cabeçalho x-fila-segredo (FILA_SEGREDO). Sem o segredo, nada é
 * processado. Reivindica o lote vencido e envia pelo canal.
 */
export async function POST(request: Request) {
  let limite = 10;
  try {
    const corpo = (await request.json()) as { limite?: unknown };
    if (typeof corpo.limite === 'number' && corpo.limite >= 1 && corpo.limite <= 100) {
      limite = Math.floor(corpo.limite);
    }
  } catch {
    // O cron manda corpo vazio ou {}: vale o lote padrão.
  }

  const resposta = await atenderPedidoFila({
    segredoInformado: request.headers.get(CABECALHO_SEGREDO_FILA),
    segredoEsperado: process.env.FILA_SEGREDO,
    processar: () => processarFilaPendente(limite),
  });
  return NextResponse.json(resposta.corpo, { status: resposta.status });
}
