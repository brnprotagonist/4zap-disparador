import { NextResponse } from 'next/server';
import { carregarNumero } from '@/lib/numero/servidor';
import { contextoAutenticado } from './autenticacao';

export const runtime = 'nodejs';

/** GET /api/numero — qualidade, limite de 24 h, uso da Kapso, perfil e relatório. */
export async function GET() {
  const contexto = await contextoAutenticado();
  if ('erro' in contexto) return contexto.erro;
  try {
    return NextResponse.json(await carregarNumero(contexto.contaId));
  } catch (causa) {
    const mensagem = causa instanceof Error ? causa.message : 'Não foi possível carregar o Número.';
    return NextResponse.json({ erros: [mensagem] }, { status: 502 });
  }
}
