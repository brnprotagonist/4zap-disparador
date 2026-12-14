import { describe, expect, it } from 'vitest';
import { agruparRelatorioDiario } from './relatorio-diario';

describe('agruparRelatorioDiario', () => {
  it('conta entregues, lidas, respostas e saídas por dia, da mais recente para a antiga', () => {
    const linhas = agruparRelatorioDiario({
      envios: [
        { status: 'entregue', enviadoEm: '2026-12-13T10:00:00Z' },
        { status: 'lida', enviadoEm: '2026-12-13T11:00:00Z' },
        { status: 'respondida', enviadoEm: '2026-12-13T12:00:00Z' },
        { status: 'enviada', enviadoEm: '2026-12-13T13:00:00Z' },
        { status: 'lida', enviadoEm: '2026-12-14T09:00:00Z' },
        { status: 'falhou', enviadoEm: '2026-12-14T09:30:00Z' },
      ],
      respostas: [
        { recebidaEm: '2026-12-13T12:05:00Z' },
        { recebidaEm: '2026-12-14T09:05:00Z' },
        { recebidaEm: '2026-12-14T09:06:00Z' },
      ],
      saidas: [{ criadoEm: '2026-12-13T12:06:00Z' }, { criadoEm: '2026-12-14T08:00:00Z' }],
      qualidadeAtual: 'amarela',
      hoje: '2026-12-14',
    });

    expect(linhas.map((l) => l.data)).toEqual(['2026-12-14', '2026-12-13']);
    expect(linhas[0]).toMatchObject({
      entregues: 1,
      lidas: 1,
      respostas: 2,
      saidas: 1,
      qualidade: 'amarela',
    });
    expect(linhas[1]).toMatchObject({
      entregues: 3,
      lidas: 2,
      respostas: 1,
      saidas: 1,
      qualidade: 'desconhecida',
    });
  });

  it('sem linhas, devolve lista vazia; qualidade por dia vence a atual', () => {
    expect(agruparRelatorioDiario({ envios: [], respostas: [], saidas: [] })).toEqual([]);
    const linhas = agruparRelatorioDiario({
      envios: [{ status: 'entregue', enviadoEm: '2026-12-14T10:00:00Z' }],
      respostas: [],
      saidas: [],
      qualidadePorDia: { '2026-12-14': 'verde' },
      qualidadeAtual: 'vermelha',
      hoje: '2026-12-14',
    });
    expect(linhas[0]?.qualidade).toBe('verde');
  });
});
