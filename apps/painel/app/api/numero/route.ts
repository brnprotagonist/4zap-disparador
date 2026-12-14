import { NextResponse } from 'next/server';
import { obterContaIdDoUsuario } from '@/lib/listas/servidor';
import { obterCanalEModo } from '@/lib/modelos/canal-servidor';
import { checklistVazio, type ChecklistPerfil } from '@/lib/protecoes/perfil';
import { LIMITE_META_24H } from '@/lib/protecoes/limite-24h';
import {
  aplicarProtecoesQualidadeNoBanco,
  lerPerfilNumero,
  lerRelatorioDiario,
  listarQualidadesModelos,
  obterTelefonesDistintos24h,
  salvarPerfilNumero,
  type QualidadeModeloGuardado,
} from '@/lib/protecoes/servidor';
import {
  avaliarUsoKapsoMes,
  janelaMesAtual,
  type AvaliacaoUsoKapso,
} from '@/lib/protecoes/uso-kapso';
import type { Qualidade } from '@/lib/protecoes/qualidade';
import { getUsuarioAtual } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/server-admin';

export const runtime = 'nodejs';

async function contextoAutenticado() {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    return {
      erro: NextResponse.json({ erros: ['Faça login para usar a aba Número.'] }, { status: 401 }),
    };
  }
  const contaId = await obterContaIdDoUsuario(usuario.id);
  if (!contaId) {
    return {
      erro: NextResponse.json({ erros: ['Usuário sem conta vinculada.'] }, { status: 403 }),
    };
  }
  return { contaId };
}

/** GET /api/numero — qualidade, limite 24h, uso Kapso, perfil e relatório diário. */
export async function GET() {
  const contexto = await contextoAutenticado();
  if ('erro' in contexto) return contexto.erro;
  const contaId = contexto.contaId;
  const supabase = createAdminClient();
  const { canal } = obterCanalEModo();

  let qualidadeNumero: Qualidade = 'desconhecida';
  let limiteTier: string | null = null;
  let usoKapso: AvaliacaoUsoKapso & { simulado: boolean } = {
    ...avaliarUsoKapsoMes({ mensagensFaturaveis: 0 }),
    simulado: true,
  };

  if (canal) {
    try {
      const info = await canal.lerQualidadeNumero();
      qualidadeNumero = info.qualidade;
      limiteTier = info.limiteTier;
    } catch {
      qualidadeNumero = 'desconhecida';
    }
    // Ao carregar a aba: amarela pausa, vermelha para (com aviso na Campanha).
    try {
      const aplicado = await aplicarProtecoesQualidadeNoBanco(canal, contaId, supabase);
      qualidadeNumero = aplicado.qualidadeNumero;
    } catch {
      // Sem a migração 0008 aplicada, a parada ainda não grava; a leitura
      // da qualidade acima continua valendo para o aviso na tela.
    }
    try {
      const janela = janelaMesAtual();
      const uso = await canal.lerUsoMes(janela);
      usoKapso = {
        ...avaliarUsoKapsoMes({ mensagensFaturaveis: uso.mensagensFaturaveis }),
        simulado: false,
      };
    } catch {
      usoKapso = { ...avaliarUsoKapsoMes({ mensagensFaturaveis: 0 }), simulado: true };
    }
  }

  const modelos: QualidadeModeloGuardado[] = await listarQualidadesModelos(
    canal,
    contaId,
    supabase,
  ).catch(() => [] as QualidadeModeloGuardado[]);

  let perfil: ChecklistPerfil;
  try {
    perfil = await lerPerfilNumero(contaId, supabase);
  } catch {
    perfil = checklistVazio();
  }

  const telefones24h = await obterTelefonesDistintos24h(contaId, supabase).catch(
    () => [] as string[],
  );
  const distintas24h = telefones24h.length;

  const relatorioDiario = await lerRelatorioDiario(contaId, qualidadeNumero, supabase).catch(
    () => [],
  );

  return NextResponse.json({
    qualidadeNumero,
    limiteTier,
    modelos,
    usoKapso,
    perfil,
    distintas24h,
    limite24h: LIMITE_META_24H,
    restante24h: Math.max(LIMITE_META_24H - distintas24h, 0),
    relatorioDiario,
  });
}

function booleanoDe(valor: unknown): boolean {
  return valor === true;
}

/** PUT /api/numero — grava o checklist manual de perfil completo. */
export async function PUT(request: Request) {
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
  const checklist: ChecklistPerfil = {
    logo: booleanoDe(registro.logo),
    descricao: booleanoDe(registro.descricao),
    horario: booleanoDe(registro.horario),
    endereco: booleanoDe(registro.endereco),
    site: booleanoDe(registro.site),
  };

  try {
    const perfil = await salvarPerfilNumero(contexto.contaId, checklist);
    return NextResponse.json({ perfil });
  } catch (causa) {
    const mensagem =
      causa instanceof Error ? causa.message : 'Não foi possível salvar o checklist do perfil.';
    return NextResponse.json({ erros: [mensagem] }, { status: 422 });
  }
}
