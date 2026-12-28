import { describe, expect, it } from 'vitest';
import { mascararTelefone } from './telefone.js';

describe('mascararTelefone', () => {
  it('mascara celular brasileiro mantendo DDD, nono dígito e os 4 últimos', () => {
    expect(mascararTelefone('+5511987651234')).toBe('(11) 9••••-1234');
  });

  it('mascara fixo brasileiro mantendo DDD e os 4 últimos', () => {
    expect(mascararTelefone('+551132341234')).toBe('(11) ••••-1234');
  });

  it('mostra só os 4 últimos dígitos de número estrangeiro', () => {
    expect(mascararTelefone('+14155551234')).toBe('••••1234');
    expect(mascararTelefone('+442079460958')).toBe('••••0958');
  });

  it('não quebra com texto sem dígitos suficientes', () => {
    expect(mascararTelefone('sem número')).toBe('••••');
    expect(mascararTelefone('+12')).toBe('••••12');
  });
});
