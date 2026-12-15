import { describe, expect, it } from 'vitest';
import { destinoSeguro } from './destino';

describe('destinoSeguro', () => {
  it('sem next, o destino padrão é "/", que escolhe a aba inicial da Conta', () => {
    expect(destinoSeguro(null)).toBe('/');
    expect(destinoSeguro('')).toBe('/');
  });

  it('respeita um next explícito e local', () => {
    expect(destinoSeguro('/campanhas')).toBe('/campanhas');
  });

  it('recusa next externo ou o próprio /login', () => {
    expect(destinoSeguro('//evil.com')).toBe('/');
    expect(destinoSeguro('https://evil.com')).toBe('/');
    expect(destinoSeguro('/login')).toBe('/');
  });
});
