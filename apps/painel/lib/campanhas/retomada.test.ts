import { describe, expect, it } from 'vitest';
import { reagendarPendentesDaCampanha } from './retomada';

type Cliente = Parameters<typeof reagendarPendentesDaCampanha>[0];

interface Operacao {
  tabela: string;
  tipo: 'select' | 'update';
  valores?: Record<string, unknown>;
  filtros: Array<[string, unknown]>;
}

interface Pendente {
  id: string;
  agendadoPara: string;
}

/** Cliente falso: registra cada consulta e devolve as linhas `na_fila` dadas. */
function clienteFalso(pendentes: Pendente[]) {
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
              ? {
                  data: pendentes.map(({ id, agendadoPara }) => ({
                    id,
                    agendado_para: agendadoPara,
                  })),
                  error: null,
                }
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

function horariosDasAtualizacoes(operacoes: Operacao[]): string[] {
  return operacoes
    .filter((operacao) => operacao.tipo === 'update')
    .map((operacao) => operacao.valores?.agendado_para as string);
}

describe('reagendarPendentesDaCampanha', () => {
  it('retomada com pendentes vencidos na sexta 16h59 parte de agora, por conta', async () => {
    const { cliente, operacoes } = clienteFalso([
      { id: 'e1', agendadoPara: '2026-12-11T12:00:00.000Z' },
      { id: 'e2', agendadoPara: '2026-12-11T12:16:00.000Z' },
      { id: 'e3', agendadoPara: '2026-12-11T14:00:00.000Z' },
    ]);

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
    expect(horariosDasAtualizacoes(operacoes)).toEqual([
      SEXTA_16H59.toISOString(),
      SEGUNDA_9H,
      '2026-12-14T16:00:00.000Z',
    ]);
  });

  it('retomada com primeiro pendente em dia futuro mantém esse dia como primeiro', async () => {
    const { cliente, operacoes } = clienteFalso([
      { id: 'e1', agendadoPara: '2027-01-04T12:00:00.000Z' },
      { id: 'e2', agendadoPara: '2027-01-04T12:16:00.000Z' },
      { id: 'e3', agendadoPara: '2027-01-05T12:00:00.000Z' },
    ]);

    const total = await reagendarPendentesDaCampanha(cliente, {
      contaId: 'conta-1',
      campanhaId: 'campanha-1',
      empresasPorDia: 2,
      agora: new Date('2026-12-28T17:00:00.000Z'), // segunda 14h em Brasília
    });

    expect(total).toBe(3);
    expect(horariosDasAtualizacoes(operacoes)).toEqual([
      '2027-01-04T12:00:00.000Z',
      '2027-01-04T16:00:00.000Z',
      '2027-01-05T12:00:00.000Z',
    ]);
  });

  it('primeiro pendente hoje mantém a partida de agora, mesmo antes do horário dele', async () => {
    const { cliente, operacoes } = clienteFalso([
      { id: 'e1', agendadoPara: '2026-12-14T18:00:00.000Z' }, // hoje às 15h
      { id: 'e2', agendadoPara: '2026-12-14T18:16:00.000Z' },
    ]);

    const total = await reagendarPendentesDaCampanha(cliente, {
      contaId: 'conta-1',
      campanhaId: 'campanha-1',
      empresasPorDia: 1,
      agora: new Date('2026-12-14T13:00:00.000Z'), // segunda 10h em Brasília
    });

    expect(total).toBe(2);
    expect(horariosDasAtualizacoes(operacoes)).toEqual([
      '2026-12-14T13:00:00.000Z',
      '2026-12-15T12:00:00.000Z',
    ]);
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
