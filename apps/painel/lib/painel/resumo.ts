import type { ResumoPainel } from './tipos';

// Ainda não há resumo real: a casca esconde o que depende dele até a tarefa
// que implementa esta consulta. O parâmetro fica na assinatura para essa tarefa.
export async function obterResumoPainel(contaId: string): Promise<ResumoPainel | null> {
  void contaId;
  return null;
}
