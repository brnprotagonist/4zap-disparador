import { NextResponse } from 'next/server';
import { ErroTrajetoriaJaIniciada } from '@/lib/aquecimento/servidor';
import { lerResumoAquecimento, responderPerguntaConexao } from '@/lib/numero/servidor';
import { contextoAutenticado } from '../autenticacao';

export const runtime = 'nodejs';

/** GET /api/numero/aquecimento — etapa e Degrau atuais, sem ler a Kapso. */
export async function GET() {
  const contexto = await contextoAutenticado();
  if ('erro' in contexto) return contexto.erro;
  try {
    return NextResponse.json({ resumo: await lerResumoAquecimento(contexto.contaId) });
  } catch (causa) {
    const mensagem =
      causa instanceof Error ? causa.message : 'Não foi possível ler a trajetória de aquecimento.';
    return NextResponse.json({ erros: [mensagem] }, { status: 502 });
  }
}

/** POST /api/numero/aquecimento — resposta da pergunta na conexão: { resposta: 'novo' | 'usado' }. */
export async function POST(request: Request) {
  const contexto = await contextoAutenticado();
  if ('erro' in contexto) return contexto.erro;
  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erros: ['Corpo do pedido inválido.'] }, { status: 422 });
  }
  const resposta = (corpo as { resposta?: unknown } | null)?.resposta;
  if (resposta !== 'novo' && resposta !== 'usado') {
    return NextResponse.json(
      { erros: ['Responda se o Número é novo ou já usado.'] },
      { status: 422 },
    );
  }
  try {
    return NextResponse.json(await responderPerguntaConexao(contexto.contaId, resposta));
  } catch (causa) {
    if (causa instanceof ErroTrajetoriaJaIniciada) {
      return NextResponse.json({ erros: [causa.message] }, { status: 409 });
    }
    const mensagem =
      causa instanceof Error ? causa.message : 'Não foi possível começar a trajetória.';
    return NextResponse.json({ erros: [mensagem] }, { status: 503 });
  }
}
