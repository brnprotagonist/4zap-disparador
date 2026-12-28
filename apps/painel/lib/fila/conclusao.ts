import type { SupabaseClient } from '@supabase/supabase-js';
import { emBlocos, lerTodasAsPaginas } from '../painel/paginacao';

export const STATUS_BLOQUEANTES_CONCLUSAO = ['na_fila', 'enviando', 'incerto'] as const;

interface LinhaCampanhaAtiva {
  id: string;
  envios: Array<{ count: number | string }> | { count: number | string } | null;
}

interface LinhaEnvioBloqueante {
  id: string;
  campanha_id: string;
}

function temAoMenosUmEnvio(linha: LinhaCampanhaAtiva): boolean {
  const envios = linha.envios;
  const contagem = Array.isArray(envios) ? envios[0] : envios;
  return Number(contagem?.count ?? 0) > 0;
}

/**
 * Marca como `concluida` toda Campanha `ativa` que tem ao menos um Envio
 * e nenhum em `na_fila`, `enviando` ou `incerto`, lendo as Campanhas e os
 * Envios bloqueantes em páginas (o PostgREST corta em 1.000 linhas) e
 * contando os Envios de cada Campanha no banco. O UPDATE exige
 * `status = 'ativa'` para não sobrescrever pausa ou cancelamento feitos
 * no meio do caminho. Devolve quantas Campanhas foram concluídas.
 */
export async function marcarCampanhasConcluidas(
  supabase: Pick<SupabaseClient, 'from'>,
  agora: Date = new Date(),
): Promise<number> {
  const campanhasAtivas = await lerTodasAsPaginas<LinhaCampanhaAtiva>(
    'as campanhas ativas',
    (de, ate) =>
      supabase
        .from('campanhas')
        .select('id,envios(count)')
        .eq('status', 'ativa')
        .order('id')
        .range(de, ate),
  );
  const comEnvio = campanhasAtivas.filter(temAoMenosUmEnvio);
  if (comEnvio.length === 0) return 0;

  const campanhasBloqueadas = new Set<string>();
  for (const bloco of emBlocos(comEnvio.map((linha) => linha.id))) {
    const bloqueantes = await lerTodasAsPaginas<LinhaEnvioBloqueante>(
      'os envios que bloqueiam a conclusão',
      (de, ate) =>
        supabase
          .from('envios')
          .select('id,campanha_id')
          .in('campanha_id', bloco)
          .in('status', [...STATUS_BLOQUEANTES_CONCLUSAO])
          .order('id')
          .range(de, ate),
    );
    for (const linha of bloqueantes) campanhasBloqueadas.add(linha.campanha_id);
  }
  const prontas = comEnvio.map((linha) => linha.id).filter((id) => !campanhasBloqueadas.has(id));

  let concluidas = 0;
  for (const bloco of emBlocos(prontas)) {
    const { data, error } = await supabase
      .from('campanhas')
      .update({ status: 'concluida', atualizado_em: agora.toISOString() })
      .in('id', bloco)
      .eq('status', 'ativa')
      .select('id');
    if (error) throw new Error(error.message);
    concluidas += (data ?? []).length;
  }
  return concluidas;
}
