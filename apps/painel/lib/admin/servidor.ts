import 'server-only';

import { createAdminClient } from '@/lib/supabase/server-admin';
import type { Recurso } from '../conta/acesso';

export interface ContaDoAdmin {
  id: string;
  nome: string;
  criadoEm: string;
  bloqueada: boolean;
  bloqueadaEm: string | null;
  usuarios: number;
  recursos: Recurso[];
  campanhasAtivas: number;
  enviosUltimas24h: number;
}

interface LinhaConta {
  id: string;
  nome: string;
  criado_em: string;
  bloqueada: boolean;
  bloqueada_em: string | null;
}

interface Pagina<T> {
  data: T[] | null;
  error: { message: string } | null;
}

// O Supabase corta cada resposta em 1000 linhas; lê página a página até vir
// uma incompleta, para a contagem por Conta não ficar silenciosamente curta.
const TAMANHO_PAGINA = 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

async function lerTodas<T>(
  descricao: string,
  pagina: (de: number, ate: number) => PromiseLike<Pagina<T>>,
): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += TAMANHO_PAGINA) {
    const { data, error } = await pagina(de, de + TAMANHO_PAGINA - 1);
    if (error) throw new Error(`Falha ao ler ${descricao}: ${error.message}`);
    const linhas = data ?? [];
    todas.push(...linhas);
    if (linhas.length < TAMANHO_PAGINA) return todas;
  }
}

function contarPorConta(linhas: { conta_id: string }[]): Map<string, number> {
  const contagem = new Map<string, number>();
  for (const { conta_id } of linhas) contagem.set(conta_id, (contagem.get(conta_id) ?? 0) + 1);
  return contagem;
}

export async function ehAdminPlataforma(userId: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from('admins_plataforma')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler admins_plataforma: ${error.message}`);
  return data !== null;
}

// Cinco consultas agregadas (uma por tabela), não uma por Conta. Envios das
// últimas 24h: status diferente de na_fila e cancelada, na mesma medida de
// tempo da fila (`coalesce(enviado_em, atualizado_em)`).
export async function listarContas(agora: Date = new Date()): Promise<ContaDoAdmin[]> {
  const supabase = createAdminClient();
  const desde = new Date(agora.getTime() - DIA_MS).toISOString();

  const [contas, usuarios, recursos, campanhas, envios] = await Promise.all([
    lerTodas<LinhaConta>('as Contas', (de, ate) =>
      supabase
        .from('contas')
        .select('id,nome,criado_em,bloqueada,bloqueada_em')
        .order('criado_em')
        .order('id')
        .range(de, ate),
    ),
    lerTodas<{ conta_id: string }>('os usuários das Contas', (de, ate) =>
      supabase.from('conta_usuarios').select('conta_id').order('user_id').range(de, ate),
    ),
    lerTodas<{ conta_id: string; recurso: Recurso }>('os recursos das Contas', (de, ate) =>
      supabase
        .from('conta_recursos')
        .select('conta_id,recurso')
        .order('conta_id')
        .order('recurso')
        .range(de, ate),
    ),
    lerTodas<{ conta_id: string }>('as campanhas ativas', (de, ate) =>
      supabase
        .from('campanhas')
        .select('conta_id')
        .eq('status', 'ativa')
        .order('id')
        .range(de, ate),
    ),
    lerTodas<{ conta_id: string }>('os envios das últimas 24 horas', (de, ate) =>
      supabase
        .from('envios')
        .select('conta_id')
        .not('status', 'in', '(na_fila,cancelada)')
        .or(`enviado_em.gte.${desde},and(enviado_em.is.null,atualizado_em.gte.${desde})`)
        .order('id')
        .range(de, ate),
    ),
  ]);

  const usuariosPorConta = contarPorConta(usuarios);
  const campanhasPorConta = contarPorConta(campanhas);
  const enviosPorConta = contarPorConta(envios);
  const recursosPorConta = new Map<string, Recurso[]>();
  for (const { conta_id, recurso } of recursos) {
    recursosPorConta.set(conta_id, [...(recursosPorConta.get(conta_id) ?? []), recurso]);
  }

  return contas.map((conta) => ({
    id: conta.id,
    nome: conta.nome,
    criadoEm: conta.criado_em,
    bloqueada: conta.bloqueada,
    bloqueadaEm: conta.bloqueada_em,
    usuarios: usuariosPorConta.get(conta.id) ?? 0,
    recursos: recursosPorConta.get(conta.id) ?? [],
    campanhasAtivas: campanhasPorConta.get(conta.id) ?? 0,
    enviosUltimas24h: enviosPorConta.get(conta.id) ?? 0,
  }));
}

export async function definirBloqueio(contaId: string, bloquear: boolean): Promise<void> {
  const { data, error } = await createAdminClient()
    .from('contas')
    .update({
      bloqueada: bloquear,
      bloqueada_em: bloquear ? new Date().toISOString() : null,
    })
    .eq('id', contaId)
    .select('id');
  if (error)
    throw new Error(`Falha ao ${bloquear ? 'bloquear' : 'desbloquear'} a Conta: ${error.message}`);
  if (!data || data.length === 0) {
    throw new Error(
      `Falha ao ${bloquear ? 'bloquear' : 'desbloquear'} a Conta: Conta não encontrada.`,
    );
  }
}

export async function definirRecurso(
  contaId: string,
  recurso: Recurso,
  ativo: boolean,
): Promise<void> {
  const supabase = createAdminClient();
  const { error } = ativo
    ? await supabase
        .from('conta_recursos')
        .upsert(
          { conta_id: contaId, recurso },
          { onConflict: 'conta_id,recurso', ignoreDuplicates: true },
        )
    : await supabase.from('conta_recursos').delete().eq('conta_id', contaId).eq('recurso', recurso);
  if (error) {
    throw new Error(
      `Falha ao ${ativo ? 'conceder' : 'tirar'} o recurso ${recurso}: ${error.message}`,
    );
  }
}
