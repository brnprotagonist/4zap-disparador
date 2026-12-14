import { describe, expect, it } from 'vitest';
import { agruparRelatorioDiario, diaEmBrasilia } from './relatorio-diario';

describe('agruparRelatorioDiario', () => {
  it('conta entregues, lidas, respostas e saídas por dia de Brasília, do mais recente ao mais antigo', () => {
    const linhas = agruparRelatorioDiario({
      envios: [
        { status: 'entregue', enviadoEm: '2026-12-13T13:00:00Z' },
        { status: 'lida', enviadoEm: '2026-12-13T14:00:00Z' },
        { status: 'respondida', enviadoEm: '2026-12-13T15:00:00Z' },
        { status: 'enviada', enviadoEm: '2026-12-13T16:00:00Z' },
        // 23h de 13/12 em Brasília, já 14/12 em UTC.
        { status: 'entregue', enviadoEm: '2026-12-14T02:00:00Z' },
        { status: 'lida', enviadoEm: '2026-12-14T12:00:00Z' },
        { status: 'falhou', enviadoEm: '2026-12-14T12:30:00Z' },
        { status: 'na_fila', enviadoEm: null },
      ],
      respostasRecebidasEm: [
        '2026-12-13T15:05:00Z',
        '2026-12-14T12:05:00Z',
        '2026-12-14T12:06:00Z',
      ],
      saidasCriadasEm: ['2026-12-13T15:06:00Z', '2026-12-14T11:00:00Z'],
      qualidadePorDia: { '2026-12-14': 'amarela', '2026-12-12': 'verde' },
    });

    expect(linhas).toEqual([
      { data: '2026-12-14', entregues: 1, lidas: 1, respostas: 2, saidas: 1, qualidade: 'amarela' },
      {
        data: '2026-12-13',
        entregues: 4,
        lidas: 2,
        respostas: 1,
        saidas: 1,
        qualidade: 'desconhecida',
      },
      { data: '2026-12-12', entregues: 0, lidas: 0, respostas: 0, saidas: 0, qualidade: 'verde' },
    ]);
  });

  it('sem dados, devolve lista vazia', () => {
    expect(
      agruparRelatorioDiario({
        envios: [],
        respostasRecebidasEm: [],
        saidasCriadasEm: [],
        qualidadePorDia: {},
      }),
    ).toEqual([]);
  });

  it('diaEmBrasilia usa o fuso de Brasília e recusa instante inválido', () => {
    expect(diaEmBrasilia('2026-12-15T02:59:00Z')).toBe('2026-12-14');
    expect(diaEmBrasilia('2026-12-15T03:00:00Z')).toBe('2026-12-15');
    expect(diaEmBrasilia('não é data')).toBeNull();
  });
});
