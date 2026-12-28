import { describe, expect, it } from 'vitest';
import { ABAS, abaAtivaParaRota, abaInicial, abasVisiveis } from './abas';

describe('ABAS', () => {
  it('tem as seis abas do painel novo, na ordem do desenho', () => {
    expect(ABAS.map((aba) => aba.rotulo)).toEqual([
      'Hoje',
      'Disparos',
      'Operações',
      'Mensagens',
      'Respostas',
      'Número',
    ]);
    expect(ABAS.map((aba) => aba.href)).toEqual([
      '/hoje',
      '/campanhas',
      '/listas',
      '/modelos',
      '/respostas',
      '/numero',
    ]);
  });

  it('não tem /empresas na navegação', () => {
    expect(ABAS.map((aba) => aba.href)).not.toContain('/empresas');
  });
});

describe('abasVisiveis', () => {
  it('sem recursos mostra as seis abas, sem Empresas', () => {
    const rotulos = abasVisiveis([]).map((aba) => aba.rotulo);
    expect(rotulos).toEqual(['Hoje', 'Disparos', 'Operações', 'Mensagens', 'Respostas', 'Número']);
  });

  it('com busca_cnpj continua sem a aba Empresas', () => {
    const abas = abasVisiveis(['busca_cnpj']);
    expect(abas.map((aba) => aba.rotulo)).toEqual([
      'Hoje',
      'Disparos',
      'Operações',
      'Mensagens',
      'Respostas',
      'Número',
    ]);
    expect(abas.map((aba) => aba.href)).not.toContain('/empresas');
  });
});

describe('abaInicial', () => {
  it('é /hoje com ou sem recursos', () => {
    expect(abaInicial([])).toBe('/hoje');
    expect(abaInicial(['busca_cnpj'])).toBe('/hoje');
  });
});

describe('abaAtivaParaRota', () => {
  it('destaca a aba da rota atual', () => {
    expect(abaAtivaParaRota('/hoje')).toBe('/hoje');
    expect(abaAtivaParaRota('/campanhas/abc')).toBe('/campanhas');
    expect(abaAtivaParaRota('/modelos')).toBe('/modelos');
  });

  it('destaca Operações em /empresas', () => {
    expect(abaAtivaParaRota('/empresas')).toBe('/listas');
  });

  it('não destaca nada em rota desconhecida', () => {
    expect(abaAtivaParaRota('/desconhecida')).toBeNull();
  });
});
