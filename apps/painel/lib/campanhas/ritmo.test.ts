import { describe, expect, it } from 'vitest';
import { ehFeriadoNacional } from './feriados';
import {
  agendarEnvios,
  diaIsoEmBrasilia,
  inicioDaCampanha,
  planoDeRetomada,
  proximoInstanteNaJanela,
  resumoDoRitmo,
} from './ritmo';

function partesBrasilia(data: Date): { diaDaSemana: number; hora: number; minuto: number } {
  const formato = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const partes = formato.formatToParts(data);
  const sigla = partes.find((p) => p.type === 'weekday')?.value ?? '';
  const diasSemana: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    diaDaSemana: diasSemana[sigla] ?? -1,
    hora: Number(partes.find((p) => p.type === 'hour')?.value ?? 0),
    minuto: Number(partes.find((p) => p.type === 'minute')?.value ?? 0),
  };
}

/** Segunda-feira 2026-12-14, 8h em Brasília (= 11h UTC). */
const SEGUNDA_8H = new Date('2026-12-14T11:00:00.000Z');
/** Sexta-feira 2026-12-18, 18h em Brasília (= 21h UTC). */
const SEXTA_18H = new Date('2026-12-18T21:00:00.000Z');

describe('agendarEnvios', () => {
  it('agenda o dia inteiro dentro da janela de segunda a sexta, 9h–17h', () => {
    const agendados = agendarEnvios({ quantidade: 10, empresasPorDia: 10, inicio: SEGUNDA_8H });
    expect(agendados).toHaveLength(10);
    for (const instante of agendados) {
      const parte = partesBrasilia(instante);
      expect(parte.diaDaSemana).toBeGreaterThanOrEqual(1);
      expect(parte.diaDaSemana).toBeLessThanOrEqual(5);
      const minutos = parte.hora * 60 + parte.minuto;
      expect(minutos).toBeGreaterThanOrEqual(9 * 60);
      expect(minutos).toBeLessThan(17 * 60);
    }
    // Espalhado: o primeiro sai às 9h e o último antes das 17h.
    expect(partesBrasilia(agendados[0] as Date).hora).toBe(9);
  });

  it('respeita o teto diário e segue para o dia útil seguinte', () => {
    const agendados = agendarEnvios({ quantidade: 6, empresasPorDia: 4, inicio: SEGUNDA_8H });
    expect(agendados).toHaveLength(6);
    const dias = new Set(
      agendados.map((d) =>
        new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d),
      ),
    );
    expect(dias.size).toBe(2);
  });

  it('pula o fim de semana: criado na sexta à noite, só sai na segunda', () => {
    const agendados = agendarEnvios({ quantidade: 3, empresasPorDia: 3, inicio: SEXTA_18H });
    expect(agendados).toHaveLength(3);
    for (const instante of agendados) {
      // Segunda-feira 2026-12-21 em Brasília.
      expect(partesBrasilia(instante).diaDaSemana).toBe(1);
    }
    expect(agendados[0]?.toISOString()).toBe('2026-12-21T12:00:00.000Z');
  });

  it('criado no sábado começa na segunda às 9h', () => {
    const sabadoMeioDia = new Date('2026-12-19T15:00:00.000Z'); // sábado 12h Brasília
    const agendados = agendarEnvios({ quantidade: 2, empresasPorDia: 2, inicio: sabadoMeioDia });
    expect(agendados[0]?.toISOString()).toBe('2026-12-21T12:00:00.000Z');
  });

  it('rodada padrão (250 em 3 dias) cabe no ritmo padrão de 85/dia', () => {
    const agendados = agendarEnvios({ quantidade: 250, empresasPorDia: 85, inicio: SEGUNDA_8H });
    expect(agendados).toHaveLength(250);
    const porDia = new Map<string, number>();
    for (const instante of agendados) {
      const chave = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(
        instante,
      );
      porDia.set(chave, (porDia.get(chave) ?? 0) + 1);
    }
    expect([...porDia.values()]).toEqual([85, 85, 80]);
    // Em ordem crescente.
    const ordenados = [...agendados].sort((a, b) => a.getTime() - b.getTime());
    expect(agendados.map((d) => d.getTime())).toEqual(ordenados.map((d) => d.getTime()));
  });

  it('pula feriados nacionais: Natal, Ano-Novo e Sexta-feira Santa', () => {
    const natal = agendarEnvios({
      quantidade: 3,
      empresasPorDia: 3,
      inicio: new Date('2026-12-25T15:00:00.000Z'),
    });
    expect(natal[0]?.toISOString()).toBe('2026-12-28T12:00:00.000Z');

    const anoNovo = agendarEnvios({
      quantidade: 2,
      empresasPorDia: 2,
      inicio: new Date('2027-01-01T12:00:00.000Z'),
    });
    expect(anoNovo[0]?.toISOString()).toBe('2027-01-04T12:00:00.000Z');

    const sextaSanta = agendarEnvios({
      quantidade: 4,
      empresasPorDia: 2,
      inicio: new Date('2026-04-02T12:00:00.000Z'),
    });
    expect(sextaSanta.map((d) => d.toISOString())).toEqual([
      '2026-04-02T12:00:00.000Z',
      '2026-04-02T16:00:00.000Z',
      '2026-04-06T12:00:00.000Z',
      '2026-04-06T16:00:00.000Z',
    ]);
  });

  it('nunca agenda em feriado nacional nem fim de semana', () => {
    const agendados = agendarEnvios({
      quantidade: 120,
      empresasPorDia: 7,
      inicio: new Date('2026-12-14T11:00:00.000Z'),
    });
    expect(agendados).toHaveLength(120);
    const dias = new Set(agendados.map(diaIsoEmBrasilia));
    expect(dias.has('2026-12-25')).toBe(false);
    expect(dias.has('2027-01-01')).toBe(false);
    for (const instante of agendados) {
      const parte = partesBrasilia(instante);
      expect(parte.diaDaSemana).toBeGreaterThanOrEqual(1);
      expect(parte.diaDaSemana).toBeLessThanOrEqual(5);
      const [ano, mes, dia] = diaIsoEmBrasilia(instante).split('-').map(Number) as [
        number,
        number,
        number,
      ];
      expect(ehFeriadoNacional(ano, mes, dia)).toBe(false);
    }
  });

  it('segunda 14h, 1 por dia, 3 envios: hoje, amanhã e depois de amanhã', () => {
    const segunda14h = new Date('2026-12-14T17:00:00.000Z');
    const agendados = agendarEnvios({ quantidade: 3, empresasPorDia: 1, inicio: segunda14h });
    expect(agendados.map((d) => d.toISOString())).toEqual([
      '2026-12-14T17:00:00.000Z',
      '2026-12-15T12:00:00.000Z',
      '2026-12-16T12:00:00.000Z',
    ]);
  });

  it('segunda 14h, 30 por dia, 5 envios: todos hoje, espalhados e antes das 17h', () => {
    const segunda14h = new Date('2026-12-14T17:00:00.000Z');
    const agendados = agendarEnvios({ quantidade: 5, empresasPorDia: 30, inicio: segunda14h });
    expect(agendados.map((d) => d.toISOString())).toEqual([
      '2026-12-14T17:00:00.000Z',
      '2026-12-14T17:36:00.000Z',
      '2026-12-14T18:12:00.000Z',
      '2026-12-14T18:48:00.000Z',
      '2026-12-14T19:24:00.000Z',
    ]);
    for (const instante of agendados) {
      const parte = partesBrasilia(instante);
      expect(parte.hora).toBeGreaterThanOrEqual(14);
      expect(parte.hora).toBeLessThan(17);
    }
  });

  it('começando dentro da janela, o primeiro dia não passa da fração do teto que cabe', () => {
    const segunda14h = new Date('2026-12-14T17:00:00.000Z');
    const agendados = agendarEnvios({ quantidade: 40, empresasPorDia: 30, inicio: segunda14h });
    const porDia = new Map<string, number>();
    for (const instante of agendados) {
      const dia = diaIsoEmBrasilia(instante);
      porDia.set(dia, (porDia.get(dia) ?? 0) + 1);
    }
    // 3h restantes de 8h: ceil(30 * 3 / 8) = 12 hoje; os outros 28 amanhã.
    expect([...porDia.values()]).toEqual([12, 28]);
    expect(Math.max(...porDia.values())).toBeLessThanOrEqual(30);
    const hoje = agendados.filter((d) => diaIsoEmBrasilia(d) === '2026-12-14');
    expect(partesBrasilia(hoje[0] as Date).hora).toBe(14);
    const ultimo = partesBrasilia(hoje[hoje.length - 1] as Date);
    expect(ultimo.hora * 60 + ultimo.minuto).toBeLessThan(17 * 60);
  });

  it('16h59 com 30 por dia agenda no máximo 1 envio hoje', () => {
    const segunda16h59 = new Date('2026-12-14T19:59:00.000Z');
    const agendados = agendarEnvios({ quantidade: 5, empresasPorDia: 30, inicio: segunda16h59 });
    expect(agendados).toHaveLength(5);
    const hoje = agendados.filter((d) => diaIsoEmBrasilia(d) === '2026-12-14');
    expect(hoje).toHaveLength(1);
    expect(hoje[0]?.toISOString()).toBe('2026-12-14T19:59:00.000Z');
    const amanha = agendados.filter((d) => diaIsoEmBrasilia(d) === '2026-12-15');
    expect(amanha).toHaveLength(4);
    for (const instante of amanha) {
      expect(partesBrasilia(instante).hora).toBeLessThan(17);
    }
  });

  it('17h em ponto não agenda nada hoje', () => {
    const segunda17h = new Date('2026-12-14T20:00:00.000Z');
    const agendados = agendarEnvios({ quantidade: 2, empresasPorDia: 30, inicio: segunda17h });
    expect(agendados.map((d) => d.toISOString())).toEqual([
      '2026-12-15T12:00:00.000Z',
      '2026-12-15T16:00:00.000Z',
    ]);
    expect(agendados.some((d) => diaIsoEmBrasilia(d) === '2026-12-14')).toBe(false);
  });
});

/** Sexta-feira 2026-12-11, 16h59 em Brasília (= 19h59 UTC). */
const SEXTA_16H59 = new Date('2026-12-11T19:59:00.000Z');
/** Segunda-feira 2026-12-14, 9h em Brasília (= 12h UTC). */
const SEGUNDA_9H = new Date('2026-12-14T12:00:00.000Z');

describe('proximoInstanteNaJanela', () => {
  it('nova tentativa de sexta 16h59 (+2 min = 17h01) cai na segunda às 9h', () => {
    const tentativa = new Date(SEXTA_16H59.getTime() + 2 * 60_000);
    expect(proximoInstanteNaJanela(tentativa).toISOString()).toBe(SEGUNDA_9H.toISOString());
  });

  it('dentro da janela fica como está', () => {
    const quartaMeioDia = new Date('2026-12-16T15:00:00.000Z');
    expect(proximoInstanteNaJanela(quartaMeioDia).toISOString()).toBe(quartaMeioDia.toISOString());
  });

  it('antes das 9h de um dia útil vai para as 9h do mesmo dia', () => {
    expect(proximoInstanteNaJanela(SEGUNDA_8H).toISOString()).toBe(SEGUNDA_9H.toISOString());
  });

  it('sábado vai para segunda às 9h', () => {
    const sabado11h = new Date('2026-12-12T14:00:00.000Z');
    expect(proximoInstanteNaJanela(sabado11h).toISOString()).toBe(SEGUNDA_9H.toISOString());
  });

  it('feriado nacional pula para o próximo dia útil às 9h', () => {
    const natalMeioDia = new Date('2026-12-25T15:00:00.000Z');
    expect(proximoInstanteNaJanela(natalMeioDia).toISOString()).toBe('2026-12-28T12:00:00.000Z');
    const sextaSanta = new Date('2026-04-03T15:00:00.000Z');
    expect(proximoInstanteNaJanela(sextaSanta).toISOString()).toBe('2026-04-06T12:00:00.000Z');
  });
});

describe('planoDeRetomada', () => {
  it('retomada na sexta 16h59 reagenda a partir de agora, no ritmo por dia', () => {
    const ids = Array.from({ length: 5 }, (_v, i) => `envio-${i}`);
    const plano = planoDeRetomada(ids, 2, SEXTA_16H59);

    expect(plano.map((p) => p.id)).toEqual(ids);
    expect(plano[0]?.agendadoPara.toISOString()).toBe(SEXTA_16H59.toISOString());
    const porDia = new Map<string, number>();
    for (const { agendadoPara } of plano) {
      const parte = partesBrasilia(agendadoPara);
      expect(parte.diaDaSemana).toBeGreaterThanOrEqual(1);
      expect(parte.diaDaSemana).toBeLessThanOrEqual(5);
      expect(parte.hora).toBeGreaterThanOrEqual(9);
      expect(parte.hora).toBeLessThan(17);
      const dia = diaIsoEmBrasilia(agendadoPara);
      porDia.set(dia, (porDia.get(dia) ?? 0) + 1);
    }
    expect([...porDia.entries()]).toEqual([
      ['2026-12-11', 1],
      ['2026-12-14', 2],
      ['2026-12-15', 2],
    ]);
  });

  it('retomada no sábado não agenda nada para o fim de semana', () => {
    const sabado11h = new Date('2026-12-12T14:00:00.000Z');
    const plano = planoDeRetomada(['a', 'b'], 85, sabado11h);
    for (const { agendadoPara } of plano) {
      expect(agendadoPara.getTime()).toBeGreaterThanOrEqual(SEGUNDA_9H.getTime());
    }
  });

  it('retomada na véspera do Natal às 16h59 agenda uma na quinta e pula o feriado', () => {
    const quinta16h59 = new Date('2026-12-24T19:59:00.000Z');
    const plano = planoDeRetomada(['a', 'b'], 1, quinta16h59);
    expect(plano.map((p) => p.agendadoPara.toISOString())).toEqual([
      '2026-12-24T19:59:00.000Z',
      '2026-12-28T12:00:00.000Z',
    ]);
  });

  it('retomada às 17h em ponto começa na segunda às 9h', () => {
    const sexta17h = new Date('2026-12-11T20:00:00.000Z');
    const plano = planoDeRetomada(['a', 'b'], 1, sexta17h);
    expect(plano.map((p) => p.agendadoPara.toISOString())).toEqual([
      '2026-12-14T12:00:00.000Z',
      '2026-12-15T12:00:00.000Z',
    ]);
  });
});

describe('resumoDoRitmo', () => {
  it('um dia: primeiro e último dia iguais, dias 1', () => {
    expect(resumoDoRitmo({ quantidade: 10, empresasPorDia: 10, inicio: SEGUNDA_8H })).toEqual({
      primeiroDia: '2026-12-14',
      ultimoDia: '2026-12-14',
      dias: 1,
    });
  });

  it('vários dias: soma o teto por dia e para no último dia com envio', () => {
    expect(resumoDoRitmo({ quantidade: 6, empresasPorDia: 4, inicio: SEGUNDA_8H })).toEqual({
      primeiroDia: '2026-12-14',
      ultimoDia: '2026-12-15',
      dias: 2,
    });
  });

  it('faixa que cruza feriado nacional pula o feriado', () => {
    const quarta8h = new Date('2026-12-23T11:00:00.000Z');
    expect(resumoDoRitmo({ quantidade: 6, empresasPorDia: 2, inicio: quarta8h })).toEqual({
      primeiroDia: '2026-12-23',
      ultimoDia: '2026-12-28',
      dias: 3,
    });
  });

  it('sem envios devolve dias 0 e datas vazias', () => {
    expect(resumoDoRitmo({ quantidade: 0, empresasPorDia: 10, inicio: SEGUNDA_8H })).toEqual({
      primeiroDia: '',
      ultimoDia: '',
      dias: 0,
    });
  });
});

describe('inicioDaCampanha', () => {
  const AGORA = new Date('2026-12-14T15:00:00.000Z'); // segunda 12h em Brasília

  it('sem inicioEm ou no dia de hoje começa agora', () => {
    expect(inicioDaCampanha(undefined, AGORA)).toBe(AGORA);
    expect(inicioDaCampanha('2026-12-14', AGORA)).toBe(AGORA);
  });

  it('dia futuro começa às 9h de Brasília', () => {
    expect(inicioDaCampanha('2026-12-15', AGORA).toISOString()).toBe('2026-12-15T12:00:00.000Z');
  });

  it('amanhã agenda o primeiro envio às 9h de Brasília do próximo dia útil', () => {
    const inicio = inicioDaCampanha('2026-12-15', AGORA);
    const agendados = agendarEnvios({ quantidade: 1, empresasPorDia: 1, inicio });
    expect(agendados[0]?.toISOString()).toBe('2026-12-15T12:00:00.000Z');
  });

  it('inicioEm num feriado começa às 9h do próximo dia útil', () => {
    const inicio = inicioDaCampanha('2026-12-25', AGORA);
    expect(inicio.toISOString()).toBe('2026-12-25T12:00:00.000Z');
    const agendados = agendarEnvios({ quantidade: 1, empresasPorDia: 1, inicio });
    expect(agendados[0]?.toISOString()).toBe('2026-12-28T12:00:00.000Z');
  });

  it('usa o dia de Brasília mesmo quando em UTC já é o dia seguinte', () => {
    const agoraNoite = new Date('2026-12-15T02:00:00.000Z'); // 23h de 14/12 em Brasília
    expect(inicioDaCampanha('2026-12-14', agoraNoite)).toBe(agoraNoite);
    expect(inicioDaCampanha('2026-12-15', agoraNoite).toISOString()).toBe(
      '2026-12-15T12:00:00.000Z',
    );
  });
});
