import { describe, expect, it } from 'vitest';
import { ABAS, abaInicial, abasVisiveis } from './abas';

describe('ABAS', () => {
  it('tem as seis abas vazias do painel, na ordem do layout', () => {
    expect(ABAS.map((aba) => aba.rotulo)).toEqual([
      'Empresas',
      'Listas',
      'Modelos',
      'Campanhas',
      'Respostas',
      'Número',
    ]);
    expect(ABAS.map((aba) => aba.href)).toEqual([
      '/empresas',
      '/listas',
      '/modelos',
      '/campanhas',
      '/respostas',
      '/numero',
    ]);
  });

  it('marca só a aba Empresas como dependente do recurso busca_cnpj', () => {
    expect(ABAS.filter((aba) => aba.recurso).map((aba) => [aba.rotulo, aba.recurso])).toEqual([
      ['Empresas', 'busca_cnpj'],
    ]);
  });
});

describe('abasVisiveis', () => {
  it('sem o recurso busca_cnpj não tem a aba Empresas', () => {
    const rotulos = abasVisiveis([]).map((aba) => aba.rotulo);
    expect(rotulos).not.toContain('Empresas');
    expect(rotulos).toEqual(['Listas', 'Modelos', 'Campanhas', 'Respostas', 'Número']);
  });

  it('com o recurso busca_cnpj tem a aba Empresas, na primeira posição', () => {
    const rotulos = abasVisiveis(['busca_cnpj']).map((aba) => aba.rotulo);
    expect(rotulos).toEqual(['Empresas', 'Listas', 'Modelos', 'Campanhas', 'Respostas', 'Número']);
  });
});

describe('abaInicial', () => {
  it('com busca_cnpj a primeira aba é /empresas', () => {
    expect(abaInicial(['busca_cnpj'])).toBe('/empresas');
  });

  it('sem o recurso a primeira aba visível é /listas, nunca /empresas', () => {
    expect(abaInicial([])).toBe('/listas');
  });
});
