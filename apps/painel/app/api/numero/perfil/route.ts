import { NextResponse } from 'next/server';
import { salvarPerfil } from '@/lib/numero/servidor';
import { checklistDeCorpo } from '@/lib/protecoes/perfil';
import { contextoAutenticado } from '../autenticacao';

export const runtime = 'nodejs';

/** PUT /api/numero/perfil — grava o checklist de perfil completo da Conta. */
export async function PUT(request: Request) {
  const contexto = await contextoAutenticado();
  if ('erro' in contexto) return contexto.erro;
  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erros: ['Corpo do pedido inválido.'] }, { status: 422 });
  }
  const perfil = checklistDeCorpo(corpo);
  try {
    await salvarPerfil(contexto.contaId, perfil);
    return NextResponse.json({ perfil });
  } catch (causa) {
    const mensagem = causa instanceof Error ? causa.message : 'Não foi possível salvar o perfil.';
    return NextResponse.json({ erros: [mensagem] }, { status: 502 });
  }
}
