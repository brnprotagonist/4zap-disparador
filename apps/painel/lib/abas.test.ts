import { describe, expect, it } from 'vitest';
import { ABAS } from './abas';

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
});
