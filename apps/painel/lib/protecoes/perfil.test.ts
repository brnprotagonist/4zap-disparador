import { describe, expect, it } from 'vitest';
import {
  checklistDeCorpo,
  checklistVazio,
  ITENS_CHECKLIST_PERFIL,
  itensFaltando,
  perfilCompleto,
} from './perfil';

describe('checklist de perfil completo', () => {
  it('tem os cinco itens da spec, nesta ordem', () => {
    expect(ITENS_CHECKLIST_PERFIL.map((item) => item.rotulo)).toEqual([
      'Logo',
      'Descrição',
      'Horário',
      'Endereço',
      'Site',
    ]);
  });

  it('só é completo com os cinco conferidos', () => {
    const vazio = checklistVazio();
    expect(perfilCompleto(vazio)).toBe(false);
    expect(itensFaltando(vazio)).toHaveLength(5);
    const completo = { logo: true, descricao: true, horario: true, endereco: true, site: true };
    expect(perfilCompleto(completo)).toBe(true);
    expect(itensFaltando(completo)).toEqual([]);
    expect(itensFaltando({ ...completo, site: false })).toEqual(['Site']);
  });
});

describe('checklistDeCorpo', () => {
  it('só true marca; o resto do corpo é ignorado', () => {
    expect(checklistDeCorpo({ logo: true, site: 'sim', extra: true })).toEqual({
      ...checklistVazio(),
      logo: true,
    });
    expect(checklistDeCorpo(null)).toEqual(checklistVazio());
  });
});
