import type { SupabaseClient } from '@supabase/supabase-js';
import { diaIsoEmBrasilia, inicioDaCampanha, planoDeRetomada } from './ritmo';

const ATUALIZACOES_EM_PARALELO = 25;

/**
 * Reagenda pelo Ritmo os envios `na_fila` de uma campanha que vai ser
 * retomada: sem isso, tudo o que venceu durante a pausa sairia de uma
 * vez, fora da janela e acima do teto por dia. O novo plano parte de
 * `agora`, salvo quando o primeiro pendente está num dia futuro: aí
 * parte das 9h de Brasília desse dia, para a retomada não antecipar o
 * início escolhido na criação. Devolve quantos envios foram reagendados.
 */
export async function reagendarPendentesDaCampanha(
  supabase: Pick<SupabaseClient, 'from'>,
  entrada: { contaId: string; campanhaId: string; empresasPorDia: number; agora: Date },
): Promise<number> {
  const { contaId, campanhaId, empresasPorDia, agora } = entrada;
  const { data, error } = await supabase
    .from('envios')
    .select('id,agendado_para')
    .eq('conta_id', contaId)
    .eq('campanha_id', campanhaId)
    .eq('status', 'na_fila')
    .order('agendado_para', { ascending: true });
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as Array<{ id: string; agendado_para: string }>;
  if (linhas.length === 0) return 0;
  const ids = linhas.map((linha) => linha.id);
  const primeiro = linhas[0] as { agendado_para: string };
  const inicioDoPlano = inicioDaCampanha(diaIsoEmBrasilia(new Date(primeiro.agendado_para)), agora);
  const plano = planoDeRetomada(ids, empresasPorDia, inicioDoPlano);

  for (let inicio = 0; inicio < plano.length; inicio += ATUALIZACOES_EM_PARALELO) {
    const fatia = plano.slice(inicio, inicio + ATUALIZACOES_EM_PARALELO);
    const resultados = await Promise.all(
      fatia.map(({ id, agendadoPara }) =>
        supabase
          .from('envios')
          .update({ agendado_para: agendadoPara.toISOString(), atualizado_em: agora.toISOString() })
          .eq('conta_id', contaId)
          .eq('campanha_id', campanhaId)
          .eq('id', id)
          .eq('status', 'na_fila'),
      ),
    );
    const falha = resultados.find((resultado) => resultado.error);
    if (falha?.error) throw new Error(falha.error.message);
  }
  return plano.length;
}
