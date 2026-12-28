import { describe, expect, it } from 'vitest';
import {
  dataEmBrasilia,
  formatarDataPorExtenso,
  fraseDePendencias,
  lerPeriodo,
  montarMetricas,
  percentual,
  saudacaoEmBrasilia,
} from './hoje';

const METRICAS = {
  enviadas: 10,
  entregues: 8,
  lidas: 4,
  respostas: 2,
  gastoCentavos: 256,
  custoPorEnvioCentavos: 32,
};

describe('saudacaoEmBrasilia', () => {
  it.each([
    ['2026-12-27T14:59:00Z', 'Bom dia.'],
    ['2026-12-27T15:00:00Z', 'Boa tarde.'],
    ['2026-12-27T20:59:00Z', 'Boa tarde.'],
    ['2026-12-27T21:00:00Z', 'Boa noite.'],
    ['2026-12-27T02:00:00Z', 'Boa noite.'],
  ])('às %s (UTC) cumprimenta com %s', (instante, esperado) => {
    expect(saudacaoEmBrasilia(new Date(instante))).toBe(esperado);
  });
});

describe('fraseDePendencias', () => {
  it('mostra tudo em dia, singular e plural', () => {
    expect(fraseDePendencias(0)).toBe('Está tudo em dia.');
    expect(fraseDePendencias(1)).toBe('1 coisa espera você.');
    expect(fraseDePendencias(4)).toBe('4 coisas esperam você.');
  });
});

describe('data por extenso em Brasília', () => {
  it('formata o dia da semana e o mês em português', () => {
    expect(formatarDataPorExtenso('2026-12-22')).toBe('Terça, 22 de dezembro');
    expect(formatarDataPorExtenso('2026-12-27')).toBe('Domingo, 27 de dezembro');
    expect(formatarDataPorExtenso('2026-01-01')).toBe('Quinta, 1 de janeiro');
  });

  it('usa o dia de Brasília, não o dia UTC', () => {
    expect(dataEmBrasilia(new Date('2026-12-28T01:30:00Z'))).toBe('Domingo, 27 de dezembro');
  });
});

describe('lerPeriodo', () => {
  it('aceita hoje, 7 e 30 e cai em hoje no resto', () => {
    expect(lerPeriodo('hoje')).toBe('hoje');
    expect(lerPeriodo('7')).toBe('7');
    expect(lerPeriodo('30')).toBe('30');
    expect(lerPeriodo('90')).toBe('hoje');
    expect(lerPeriodo(['7', '30'])).toBe('7');
    expect(lerPeriodo(undefined)).toBe('hoje');
  });
});

describe('percentual', () => {
  it('arredonda a razão em porcentagem', () => {
    expect(percentual(1, 3)).toBe('33%');
    expect(percentual(2, 3)).toBe('67%');
    expect(percentual(0, 5)).toBe('0%');
    expect(percentual(5, 5)).toBe('100%');
  });

  it('devolve nulo quando o divisor é zero ou inválido', () => {
    expect(percentual(0, 0)).toBeNull();
    expect(percentual(3, 0)).toBeNull();
    expect(percentual(Number.NaN, 2)).toBeNull();
  });
});

describe('montarMetricas', () => {
  it('monta as cinco métricas com as dicas do desenho', () => {
    const metricas = montarMetricas({ metricas: METRICAS, periodo: 'hoje', limiteHoje: 120 });
    expect(metricas.map((metrica) => metrica.rotulo)).toEqual([
      'Enviadas',
      'Entregues',
      'Lidas',
      'Respostas',
      'Gasto estimado',
    ]);
    const semNbsp = (texto: string) => texto.replace(/\u00a0/g, ' ');
    expect(
      metricas.map((metrica) => ({
        ...metrica,
        valor: semNbsp(metrica.valor),
        dica: semNbsp(metrica.dica),
      })),
    ).toEqual([
      { chave: 'enviadas', rotulo: 'Enviadas', valor: '10', dica: 'de 120' },
      { chave: 'entregues', rotulo: 'Entregues', valor: '8', dica: '80%' },
      { chave: 'lidas', rotulo: 'Lidas', valor: '4', dica: '50%' },
      { chave: 'respostas', rotulo: 'Respostas', valor: '2', dica: '25%' },
      {
        chave: 'gasto',
        rotulo: 'Gasto estimado',
        valor: 'R$ 2,56',
        dica: 'R$ 0,32 por envio',
      },
    ]);
  });

  it('não mostra o limite fora de hoje e mostra — quando um valor falta', () => {
    const metricas = montarMetricas({
      metricas: {
        enviadas: 0,
        entregues: 0,
        lidas: 0,
        respostas: 0,
        gastoCentavos: 0,
        custoPorEnvioCentavos: null,
      },
      periodo: '7',
      limiteHoje: 120,
    });
    expect(metricas[0]?.dica).toBe('no período');
    expect(metricas[1]?.dica).toBe('—');
    expect(metricas[2]?.dica).toBe('—');
    expect(metricas[3]?.dica).toBe('—');
    expect(metricas[4]?.dica).toBe('—');

    const semLimite = montarMetricas({
      metricas: METRICAS,
      periodo: 'hoje',
      limiteHoje: null,
    });
    expect(semLimite[0]?.dica).toBe('—');
  });
});
