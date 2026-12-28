import { describe, expect, it } from 'vitest';
import { plural } from './plural';

describe('plural', () => {
  it('usa o singular só para 1 e o plural para o resto', () => {
    expect(plural(1, 'empresa', 'empresas')).toBe('1 empresa');
    expect(plural(0, 'empresa', 'empresas')).toBe('0 empresas');
    expect(plural(2, 'empresa', 'empresas')).toBe('2 empresas');
    expect(plural(1, 'pronta', 'prontas')).toBe('1 pronta');
    expect(plural(3, 'balão', 'balões')).toBe('3 balões');
  });
});
