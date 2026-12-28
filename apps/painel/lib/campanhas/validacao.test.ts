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

describe('validarCampanha: inicioEm', () => {
  const AGORA = new Date('2026-12-14T15:00:00.000Z'); // 14/12, 12h em Brasília

  it('aceita hoje e até 60 dias à frente, preservando inicioEm', () => {
    const hoje = validarCampanha({ ...base, inicioEm: '2026-12-14' }, AGORA);
    expect(hoje.ok).toBe(true);
    if (hoje.ok) expect(hoje.valor.inicioEm).toBe('2026-12-14');

    expect(validarCampanha({ ...base, inicioEm: '2027-02-12' }, AGORA).ok).toBe(true);

    const semCampo = validarCampanha(base, AGORA);
    expect(semCampo.ok).toBe(true);
    if (semCampo.ok) expect('inicioEm' in semCampo.valor).toBe(false);
  });

  it('recusa data no passado', () => {
    const resultado = validarCampanha({ ...base, inicioEm: '2026-12-13' }, AGORA);
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.erros.join(' ')).toMatch(/passado/);
  });

  it('recusa data mais de 60 dias à frente', () => {
    const resultado = validarCampanha({ ...base, inicioEm: '2027-02-13' }, AGORA);
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.erros.join(' ')).toMatch(/60/);
  });

  it.each(['', '2026-02-30', '2026-13-01', '25/12/2026', '2026-2-3', 'amanhã'])(
    'recusa data malformada ou inexistente: %s',
    (inicioEm) => {
      const resultado = validarCampanha({ ...base, inicioEm }, AGORA);
      expect(resultado.ok).toBe(false);
    },
  );

  it('usa o dia de Brasília para o limite de passado', () => {
    const agoraNoite = new Date('2026-12-15T02:00:00.000Z'); // 23h de 14/12 em Brasília
    expect(validarCampanha({ ...base, inicioEm: '2026-12-14' }, agoraNoite).ok).toBe(true);
    expect(validarCampanha({ ...base, inicioEm: '2026-12-13' }, agoraNoite).ok).toBe(false);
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
