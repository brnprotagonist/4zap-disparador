import type { CanalWhatsApp, CategoriaModelo, ModoCanal, StatusModelo } from '@4zap/whatsapp';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ModeloGuardado } from './tipos';

export interface MudancaModelo {
  status: StatusModelo;
  categoriaAprovada: CategoriaModelo;
}

/**
 * Modelos cujo status na Meta ainda pode mudar: pendentes, aprovados (a Meta
 * pode pausar, desativar ou reclassificar um aprovado) e desconhecidos (um
 * pausado pela Meta volta a APPROVED), criados de verdade.
 */
export function modelosParaAtualizar(modelos: ReadonlyArray<ModeloGuardado>): ModeloGuardado[] {
  return modelos.filter(
    (modelo) =>
      (modelo.status === 'pendente' ||
        modelo.status === 'aprovado' ||
        modelo.status === 'desconhecido') &&
      !modelo.simulado,
  );
}

/** Lê um Modelo na Meta. Devolve a mudança, ou `null` se nada mudou. Lança se a leitura falhar. */
export async function lerMudancaDoModelo(
  canal: CanalWhatsApp,
  modelo: ModeloGuardado,
): Promise<MudancaModelo | null> {
  const info = await canal.lerModelo(modelo.nome);
  if (info.status === modelo.status && info.categoria === modelo.categoriaAprovada) return null;
  return { status: info.status, categoriaAprovada: info.categoria };
}

/**
 * Lê na camada WhatsApp o status e a categoria aprovada dos Modelos
 * pendentes, aprovados e desconhecidos. No Modo sandbox nada é lido (a criação foi simulada). Um
 * Modelo que falhar na leitura fica como está.
 */
export async function lerMudancasDosModelos(
  canal: CanalWhatsApp | null,
  modo: ModoCanal,
  modelos: ReadonlyArray<ModeloGuardado>,
): Promise<Map<string, MudancaModelo>> {
  const mudancas = new Map<string, MudancaModelo>();
  if (modo === 'sandbox' || canal === null) return mudancas;
  for (const modelo of modelosParaAtualizar(modelos)) {
    try {
      const mudanca = await lerMudancaDoModelo(canal, modelo);
      if (mudanca !== null) mudancas.set(modelo.id, mudanca);
    } catch {
      continue;
    }
  }
  return mudancas;
}

export async function gravarMudancaModelo(
  supabase: SupabaseClient,
  contaId: string,
  modeloId: string,
  mudanca: MudancaModelo,
  agora: Date = new Date(),
): Promise<void> {
  const { error } = await supabase
    .from('modelos')
    .update({
      status: mudanca.status,
      categoria_aprovada: mudanca.categoriaAprovada,
      atualizado_em: agora.toISOString(),
    })
    .eq('conta_id', contaId)
    .eq('id', modeloId);
  if (error) throw new Error(error.message);
}

/** Atualiza status e categoria aprovada dos Modelos pendentes, aprovados e desconhecidos da Conta e devolve a lista nova. */
export async function atualizarModelosPendentes(
  supabase: SupabaseClient,
  contaId: string,
  canal: CanalWhatsApp | null,
  modo: ModoCanal,
  modelos: ReadonlyArray<ModeloGuardado>,
): Promise<ModeloGuardado[]> {
  const mudancas = await lerMudancasDosModelos(canal, modo, modelos);
  for (const [modeloId, mudanca] of mudancas) {
    await gravarMudancaModelo(supabase, contaId, modeloId, mudanca);
  }
  return modelos.map((modelo) => {
    const mudanca = mudancas.get(modelo.id);
    return mudanca ? { ...modelo, ...mudanca } : modelo;
  });
}
