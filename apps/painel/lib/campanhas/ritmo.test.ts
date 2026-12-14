import { describe, expect, it } from 'vitest';
import { agendarEnvios } from './ritmo';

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
});
