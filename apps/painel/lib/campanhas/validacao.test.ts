import { describe, expect, it } from 'vitest';
import {
  baloesAprovadosDoModelo,
  baloesSemModeloAprovado,
  modeloPodeDisparar,
  validarCampanha,
  type EntradaCampanha,
} from './validacao';

const base: EntradaCampanha = {
  listaId: 'lista-1',
  modeloId: 'modelo-1',
  baloes: [1],
  quantidade: 250,
  dias: 3,
  empresasPorDia: 85,
};

describe('validarCampanha', () => {
  it('aceita a rodada padrão: 250 empresas em 3 dias a 85/dia', () => {
    const resultado = validarCampanha(base);
    expect(resultado.ok).toBe(true);
  });

  it('recusa quantidade acima de 250 (limite da rodada)', () => {
    const resultado = validarCampanha({ ...base, quantidade: 251, empresasPorDia: 100 });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.erros.join(' ')).toContain('250');
  });

  it('recusa ritmo que não comporta a quantidade nos dias escolhidos', () => {
    const resultado = validarCampanha({ ...base, dias: 3, empresasPorDia: 10 });
    expect(resultado.ok).toBe(false);
  });

  it('exige o 1º balão', () => {
    const resultado = validarCampanha({ ...base, baloes: [2] });
    expect(resultado.ok).toBe(false);
  });
});

describe('balões aprovados', () => {
  it('hoje só o 1º balão tem modelo aprovado próprio', () => {
    expect(baloesAprovadosDoModelo({ balao2: null, balao3: null })).toEqual([1]);
    expect(baloesAprovadosDoModelo({ balao2: 'texto', balao3: 'texto' })).toEqual([1]);
  });

  it('aponta os balões pedidos sem modelo aprovado', () => {
    expect(baloesSemModeloAprovado([1, 2], [1])).toEqual([2]);
    expect(baloesSemModeloAprovado([1], [1])).toEqual([]);
  });
});

describe('modeloPodeDisparar', () => {
  it('modelo aprovado pode disparar em qualquer modo', () => {
    expect(modeloPodeDisparar({ status: 'aprovado', simulado: false }, 'producao')).toBe(true);
    expect(modeloPodeDisparar({ status: 'aprovado', simulado: false }, 'sandbox')).toBe(true);
  });

  it.each(['pendente', 'reprovado', 'desconhecido'])(
    'modelo %s não dispara em produção',
    (status) => {
      expect(modeloPodeDisparar({ status, simulado: false }, 'producao')).toBe(false);
    },
  );

  it('a criação simulada do sandbox vale só no sandbox', () => {
    expect(modeloPodeDisparar({ status: 'aprovado', simulado: true }, 'sandbox')).toBe(true);
    expect(modeloPodeDisparar({ status: 'aprovado', simulado: true }, 'producao')).toBe(false);
    expect(modeloPodeDisparar({ status: 'pendente', simulado: true }, 'producao')).toBe(false);
  });

  it('modelo real pendente não dispara nem no sandbox', () => {
    expect(modeloPodeDisparar({ status: 'pendente', simulado: false }, 'sandbox')).toBe(false);
  });
});
