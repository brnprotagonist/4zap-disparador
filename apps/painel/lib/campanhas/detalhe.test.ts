import { describe, expect, it } from 'vitest';
import { contarEnviosPorDia, resumoEnviosPorStatus } from './detalhe';

describe('contarEnviosPorDia', () => {
  it('agrupa por dia em Brasília e ordena os dias', () => {
    const envios = [
      { agendadoPara: '2026-12-24T14:00:00.000Z' },
      { agendadoPara: '2026-12-23T12:30:00.000Z' },
      // 01h UTC do dia 24 ainda é 22h do dia 23 em Brasília.
      { agendadoPara: '2026-12-24T01:00:00.000Z' },
      { agendadoPara: 'inválido' },
    ];
    expect(contarEnviosPorDia(envios)).toEqual([
      { dia: '2026-12-23', total: 2 },
      { dia: '2026-12-24', total: 1 },
    ]);
  });
});

describe('resumoEnviosPorStatus', () => {
  it('mostra só status com contagem, nos rótulos do domínio', () => {
    expect(resumoEnviosPorStatus({ na_fila: 2, enviada: 3, falhou: 0 })).toBe(
      'Na fila: 2 · Enviada: 3',
    );
    expect(resumoEnviosPorStatus({})).toBe('');
  });
});
