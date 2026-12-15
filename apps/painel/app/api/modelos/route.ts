import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import { atualizarModelosPendentes } from '@/lib/modelos/atualizacao';
import { obterCanalEModo } from '@/lib/modelos/canal-servidor';
import { inserirModelo, listarModelos, resolverContaId } from '@/lib/modelos/repositorio';
import { submeterModelo } from '@/lib/modelos/servico';
import {
  validarModelo,
  type CategoriaEscolhida,
  type EntradaModelo,
} from '@/lib/modelos/validacao';
import { createSupabaseServerClient, getUsuarioAtual } from '@/lib/supabase/server';

function textoDe(valor: unknown): string {
  return typeof valor === 'string' ? valor : '';
}

async function contextoAutenticado() {
  const usuario = await getUsuarioAtual();
  if (!usuario)
    return {
      erro: NextResponse.json({ erros: ['Faça login para usar os modelos.'] }, { status: 401 }),
    };
  const supabase = await createSupabaseServerClient();
  const conta = await resolverContaId(supabase, usuario.id);
  if (conta.situacao !== 'ok') {
    return {
      erro: NextResponse.json(
        {
          erros: [
            conta.situacao === 'bloqueada'
              ? MENSAGEM_CONTA_BLOQUEADA
              : 'Usuário sem conta vinculada: não dá para guardar modelos.',
          ],
        },
        { status: 403 },
      ),
    };
  }
  return { supabase, contaId: conta.contaId };
}

export async function GET() {
  const contexto = await contextoAutenticado();
  if ('erro' in contexto) return contexto.erro;
  try {
    const modelos = await listarModelos(contexto.supabase, contexto.contaId);
    try {
      const { canal, modo } = obterCanalEModo();
      const atualizados = await atualizarModelosPendentes(
        contexto.supabase,
        contexto.contaId,
        canal,
        modo,
        modelos,
      );
      return NextResponse.json({ modelos: atualizados });
    } catch {
      return NextResponse.json({
        modelos,
        aviso: 'Não foi possível atualizar o status dos modelos pendentes agora.',
      });
    }
  } catch {
    return NextResponse.json(
      { erros: ['Não foi possível listar os modelos guardados.'] },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const contexto = await contextoAutenticado();
  if ('erro' in contexto) return contexto.erro;

  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erros: ['Corpo do pedido inválido.'] }, { status: 422 });
  }
  const registro =
    typeof corpo === 'object' && corpo !== null ? (corpo as Record<string, unknown>) : {};

  const entrada: EntradaModelo = {
    nome: textoDe(registro.nome),
    categoria: (registro.categoria === 'utilidade'
      ? 'utilidade'
      : 'marketing') as CategoriaEscolhida,
    imagemUrl: textoDe(registro.imagemUrl),
    legenda: textoDe(registro.legenda),
    balao2: textoDe(registro.balao2),
    balao3: textoDe(registro.balao3),
    ...(Array.isArray(registro.botoes) ? { botoes: registro.botoes } : {}),
  };
  // Categoria fora do enum chega como texto livre para a validação recusar.
  if (
    typeof registro.categoria === 'string' &&
    registro.categoria !== 'marketing' &&
    registro.categoria !== 'utilidade'
  ) {
    return NextResponse.json(
      { erros: ['Categoria inválida: escolha marketing ou utilidade.'] },
      { status: 422 },
    );
  }

  const validado = validarModelo(entrada);
  if (!validado.ok) {
    return NextResponse.json({ erros: validado.erros }, { status: 422 });
  }

  let submissao;
  try {
    const { canal, modo } = obterCanalEModo();
    submissao = await submeterModelo(canal, modo, validado.valor);
  } catch (causa) {
    const mensagem =
      causa instanceof Error ? causa.message : 'Não foi possível enviar o modelo para aprovação.';
    return NextResponse.json({ erros: [mensagem] }, { status: 503 });
  }

  try {
    const modelo = await inserirModelo(
      contexto.supabase,
      contexto.contaId,
      validado.valor,
      submissao,
    );
    return NextResponse.json({ modelo }, { status: 201 });
  } catch (causa) {
    const mensagem = causa instanceof Error ? causa.message : 'Não foi possível guardar o modelo.';
    return NextResponse.json({ erros: [mensagem] }, { status: 500 });
  }
}
