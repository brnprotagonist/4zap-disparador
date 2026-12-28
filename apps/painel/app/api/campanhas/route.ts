import { NextResponse } from 'next/server';
import { MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import {
  criarCampanha,
  lerLimitePorDiaDaConta,
  lerUsoKapsoMes,
  listarCampanhasDaConta,
  listarOpcoesDaCampanha,
} from '@/lib/campanhas/servidor';
import { calcularCustoPrevisto } from '@/lib/campanhas/custo';
import { validarCampanha, type EntradaCampanha } from '@/lib/campanhas/validacao';
import { obterContaIdDoUsuario } from '@/lib/listas/servidor';
import { obterCanalEModo } from '@/lib/modelos/canal-servidor';
import { getUsuarioAtual } from '@/lib/supabase/server';
import type { UsoKapsoMes } from '@/lib/campanhas/tipos';

export const runtime = 'nodejs';

async function contextoAutenticado() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return {
      erro: NextResponse.json({ erros: ['Faça login para usar as campanhas.'] }, { status: 401 }),
    };
  }
  const conta = await obterContaIdDoUsuario(usuario.id);
  if (conta.situacao !== 'ok') {
    return {
      erro: NextResponse.json(
        {
          erros: [
            conta.situacao === 'bloqueada'
              ? MENSAGEM_CONTA_BLOQUEADA
              : 'Usuário sem conta vinculada.',
          ],
        },
        { status: 403 },
      ),
    };
  }
  const contaId = conta.contaId;
  return { contaId };
}

/** Uso da Kapso no mês, sem derrubar a tela quando o canal não responde. */
async function usoKapsoAtual(): Promise<UsoKapsoMes | null> {
  try {
    const { canal, modo } = obterCanalEModo();
    if (modo === 'sandbox') {
      return { mensagensFaturaveis: 0, limite: 2000, simulado: true };
    }
    return await lerUsoKapsoMes(canal);
  } catch {
    return null;
  }
}

/** GET /api/campanhas — listas, modelos, campanhas, uso da Kapso e limite por dia. */
export async function GET() {
  const contexto = await contextoAutenticado();
  if ('erro' in contexto) return contexto.erro;
  try {
    const [opcoes, campanhas, usoKapsoMes, limitePorDia] = await Promise.all([
      listarOpcoesDaCampanha(contexto.contaId),
      listarCampanhasDaConta(contexto.contaId),
      usoKapsoAtual(),
      lerLimitePorDiaDaConta(contexto.contaId),
    ]);
    return NextResponse.json({
      listas: opcoes.listas,
      modelos: opcoes.modelos,
      campanhas,
      usoKapsoMes,
      limitePorDia,
    });
  } catch (causa) {
    const mensagem =
      causa instanceof Error ? causa.message : 'Não foi possível carregar as campanhas.';
    return NextResponse.json({ erros: [mensagem] }, { status: 502 });
  }
}

function numeroDe(valor: unknown): number {
  return typeof valor === 'number' ? valor : Number.NaN;
}

/** POST /api/campanhas — valida no servidor e cria campanha + fila. */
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

  const inicioEm =
    typeof registro.inicioEm === 'string'
      ? registro.inicioEm
      : registro.inicioEm === undefined || registro.inicioEm === null
        ? undefined
        : '';
  const entrada: EntradaCampanha = {
    nome: typeof registro.nome === 'string' ? registro.nome : '',
    listaId: typeof registro.listaId === 'string' ? registro.listaId : '',
    modeloId: typeof registro.modeloId === 'string' ? registro.modeloId : '',
    baloes: Array.isArray(registro.baloes)
      ? registro.baloes.filter((b): b is number => typeof b === 'number')
      : [],
    quantidade: numeroDe(registro.quantidade),
    dias: numeroDe(registro.dias),
    empresasPorDia: numeroDe(registro.empresasPorDia),
    ...(inicioEm !== undefined ? { inicioEm } : {}),
  };

  const agora = new Date();
  const validado = validarCampanha(entrada, agora);
  if (!validado.ok) {
    return NextResponse.json({ erros: validado.erros }, { status: 422 });
  }

  try {
    const criada = await criarCampanha(contexto.contaId, validado.valor, agora);
    const custoPrevisto = calcularCustoPrevisto({
      categoria: criada.categoria,
      quantidade: criada.quantidade,
      baloes: criada.baloes.length,
    });
    return NextResponse.json({ campanha: criada, custoPrevisto }, { status: 201 });
  } catch (causa) {
    const mensagem = causa instanceof Error ? causa.message : 'Não foi possível criar a campanha.';
    return NextResponse.json({ erros: [mensagem] }, { status: 422 });
  }
}
