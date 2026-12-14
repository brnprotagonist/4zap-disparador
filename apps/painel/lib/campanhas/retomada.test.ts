import { describe, expect, it } from 'vitest';
import { reagendarPendentesDaCampanha } from './retomada';

type Cliente = Parameters<typeof reagendarPendentesDaCampanha>[0];

interface Operacao {
  tabela: string;
  tipo: 'select' | 'update';
  valores?: Record<string, unknown>;
  filtros: Array<[string, unknown]>;
}

/** Cliente falso: registra cada consulta e devolve as linhas `na_fila` dadas. */
function clienteFalso(idsNaFila: string[]) {
  const operacoes: Operacao[] = [];
  const cliente = {
    from(tabela: string) {
      const operacao: Operacao = { tabela, tipo: 'select', filtros: [] };
      operacoes.push(operacao);
      const consulta = {
        select: () => consulta,
        update: (valores: Record<string, unknown>) => {
          operacao.tipo = 'update';
          operacao.valores = valores;
          return consulta;
        },
        eq: (coluna: string, valor: unknown) => {
          operacao.filtros.push([coluna, valor]);
          return consulta;
        },
        order: () => consulta,
        then: (resolver: (valor: unknown) => unknown) =>
          resolver(
            operacao.tipo === 'select'
              ? { data: idsNaFila.map((id) => ({ id })), error: null }
              : { error: null },
          ),
      };
      return consulta;
    },
  };
  return { cliente: cliente as unknown as Cliente, operacoes };
}

/** Sexta-feira 2026-12-11, 16h59 em Brasília. */
const SEXTA_16H59 = new Date('2026-12-11T19:59:00.000Z');
/** Segunda-feira 2026-12-14, 9h em Brasília. */
const SEGUNDA_9H = '2026-12-14T12:00:00.000Z';

describe('reagendarPendentesDaCampanha', () => {
  it('retomada na sexta 16h59 reagenda os pendentes a partir de segunda 9h, por conta', async () => {
    const { cliente, operacoes } = clienteFalso(['e1', 'e2', 'e3']);

    const total = await reagendarPendentesDaCampanha(cliente, {
      contaId: 'conta-1',
      campanhaId: 'campanha-1',
      empresasPorDia: 2,
      agora: SEXTA_16H59,
    });

    expect(total).toBe(3);
    for (const operacao of operacoes) {
      expect(operacao.tabela).toBe('envios');
      expect(operacao.filtros).toContainEqual(['conta_id', 'conta-1']);
      expect(operacao.filtros).toContainEqual(['campanha_id', 'campanha-1']);
      expect(operacao.filtros).toContainEqual(['status', 'na_fila']);
    }
    const atualizacoes = operacoes.filter((operacao) => operacao.tipo === 'update');
    expect(atualizacoes.map((a) => a.filtros.find(([coluna]) => coluna === 'id')?.[1])).toEqual([
      'e1',
      'e2',
      'e3',
    ]);
    const horarios = atualizacoes.map((a) => a.valores?.agendado_para as string);
    expect(horarios[0]).toBe(SEGUNDA_9H);
    expect(horarios[1]).toBe('2026-12-14T16:00:00.000Z');
    expect(horarios[2]).toBe('2026-12-15T12:00:00.000Z');
  });

  it('sem pendentes, nada é atualizado', async () => {
    const { cliente, operacoes } = clienteFalso([]);
    const total = await reagendarPendentesDaCampanha(cliente, {
      contaId: 'conta-1',
      campanhaId: 'campanha-1',
      empresasPorDia: 85,
      agora: SEXTA_16H59,
    });
    expect(total).toBe(0);
    expect(operacoes.filter((operacao) => operacao.tipo === 'update')).toHaveLength(0);
  });
});
