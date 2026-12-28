import { describe, expect, it } from 'vitest';
import { ehFeriadoNacional } from './feriados';

describe('ehFeriadoNacional', () => {
  it.each([
    [1, 1],
    [4, 21],
    [5, 1],
    [9, 7],
    [10, 12],
    [11, 2],
    [11, 15],
    [11, 20],
    [12, 25],
  ])('reconhece a data fixa %i-%i em qualquer ano', (mes, dia) => {
    expect(ehFeriadoNacional(2026, mes, dia)).toBe(true);
    expect(ehFeriadoNacional(2027, mes, dia)).toBe(true);
  });

  it('reconhece a Sexta-feira Santa calculada pela Páscoa', () => {
    expect(ehFeriadoNacional(2024, 3, 29)).toBe(true);
    expect(ehFeriadoNacional(2025, 4, 18)).toBe(true);
    expect(ehFeriadoNacional(2026, 4, 3)).toBe(true);
    expect(ehFeriadoNacional(2027, 3, 26)).toBe(true);
  });

  it('não marca vésperas, pontos facultativos nem datas comuns', () => {
    expect(ehFeriadoNacional(2026, 4, 2)).toBe(false);
    expect(ehFeriadoNacional(2026, 4, 4)).toBe(false);
    expect(ehFeriadoNacional(2026, 2, 17)).toBe(false);
    expect(ehFeriadoNacional(2026, 6, 4)).toBe(false);
    expect(ehFeriadoNacional(2026, 12, 24)).toBe(false);
    expect(ehFeriadoNacional(2027, 1, 2)).toBe(false);
  });
});
