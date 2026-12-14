import { describe, expect, it } from 'vitest';
import { avaliarUsoKapsoMes, erroBloqueioUsoKapso, janelaMesAtual } from './uso-kapso';

describe('uso da Kapso no mês (limite 2.000)', () => {
  it('abaixo de 80% é só informação e pode confirmar', () => {
    const avaliacao = avaliarUsoKapsoMes({ mensagensFaturaveis: 1599 });
    expect(avaliacao.nivel).toBe('ok');
    expect(avaliacao.podeConfirmar).toBe(true);
    expect(avaliacao.percentual).toBeCloseTo(79.95);
    expect(erroBloqueioUsoKapso(avaliacao)).toBeNull();
  });

  it('aos 80% (1.600) avisa antes de passar do limite', () => {
    const avaliacao = avaliarUsoKapsoMes({ mensagensFaturaveis: 1600 });
    expect(avaliacao.nivel).toBe('aviso');
    expect(avaliacao.percentual).toBe(80);
    expect(avaliacao.podeConfirmar).toBe(true);
    expect(avaliacao.mensagem).toContain('perto do limite');
  });

  it('aos 100% (2.000) bloqueia a confirmação de nova campanha', () => {
    const avaliacao = avaliarUsoKapsoMes({ mensagensFaturaveis: 2000 });
    expect(avaliacao.nivel).toBe('bloqueado');
    expect(avaliacao.podeConfirmar).toBe(false);
    expect(erroBloqueioUsoKapso(avaliacao)).toContain('não podem ser confirmadas');
    expect(avaliarUsoKapsoMes({ mensagensFaturaveis: 2100 }).nivel).toBe('bloqueado');
  });

  it('a janela é o mês corrente, do dia 1 ao próximo mês', () => {
    expect(janelaMesAtual(new Date('2026-12-14T10:00:00Z'))).toEqual({
      inicio: '2026-12-01',
      fim: '2027-01-01',
    });
    expect(janelaMesAtual(new Date('2026-01-31T10:00:00Z')).fim).toBe('2026-02-01');
  });
});
