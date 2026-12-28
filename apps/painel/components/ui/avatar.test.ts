import { describe, expect, it } from 'vitest';
import { iniciaisDoNome, tomDoNome } from './avatar-utils';

describe('iniciaisDoNome', () => {
  it('usa a primeira e a segunda palavra com mais de duas letras', () => {
    expect(iniciaisDoNome('Confeitaria Central')).toBe('CC');
    expect(iniciaisDoNome('Café Vó Nina')).toBe('CN');
  });

  it('usa só a primeira letra quando não há segunda palavra', () => {
    expect(iniciaisDoNome('Padaria')).toBe('P');
    expect(iniciaisDoNome('Pão')).toBe('P');
  });

  it('devolve vazio para nome vazio', () => {
    expect(iniciaisDoNome('')).toBe('');
    expect(iniciaisDoNome('   ')).toBe('');
  });
});

describe('tomDoNome', () => {
  it('é estável para o mesmo nome e fica entre 1 e 5', () => {
    const nomes = ['Confeitaria Central', 'Café Vó Nina', 'Padaria Pão da Praça', 'Z', ''];
    for (const nome of nomes) {
      const tom = tomDoNome(nome);
      expect(tom).toBe(tomDoNome(nome));
      expect(tom).toBeGreaterThanOrEqual(1);
      expect(tom).toBeLessThanOrEqual(5);
    }
  });

  it('varia entre nomes diferentes', () => {
    const tons = new Set(
      ['Ana', 'Bia', 'Caio', 'Duda', 'Eva', 'Fábio', 'Gabi', 'Hugo'].map(tomDoNome),
    );
    expect(tons.size).toBeGreaterThan(1);
  });
});
