import { describe, expect, it } from 'vitest';
import { calcularCustoPrevisto, categoriaDoCusto, LIMITE_KAPSO_MES, formatarReais } from './custo';

describe('calcularCustoPrevisto', () => {
  it('marketing: R$ 0,32 por balão entregue × quantidade × balões', () => {
    const previsao = calcularCustoPrevisto({ categoria: 'marketing', quantidade: 250, baloes: 1 });
    expect(previsao.custoPorBalaoCentavos).toBe(32);
    expect(previsao.totalCentavos).toBe(8_000);
    expect(formatarReais(previsao.totalCentavos)).toContain('80,00');
    expect(previsao.mensagensPrevistas).toBe(250);
  });

  it('utilidade: R$ 0,035 por balão, somando os balões extras', () => {
    const previsao = calcularCustoPrevisto({ categoria: 'utilidade', quantidade: 100, baloes: 2 });
    expect(previsao.totalCentavos).toBeCloseTo(700);
    expect(previsao.mensagensPrevistas).toBe(200);
  });

  it('o limite do plano grátis da Kapso é de 2.000 mensagens no mês', () => {
    expect(LIMITE_KAPSO_MES).toBe(2000);
  });
});

describe('categoriaDoCusto', () => {
  it('usa a categoria aprovada pela Meta quando ela existe', () => {
    const categoria = categoriaDoCusto({ categoria: 'utilidade', categoriaAprovada: 'marketing' });
    expect(categoria).toBe('marketing');
    expect(calcularCustoPrevisto({ categoria, quantidade: 250, baloes: 1 }).totalCentavos).toBe(
      8_000,
    );
  });

  it('sem categoria aprovada, usa a declarada', () => {
    expect(categoriaDoCusto({ categoria: 'utilidade', categoriaAprovada: null })).toBe('utilidade');
  });
});
