import { describe, expect, it } from 'vitest';
import { RAMOS_COMUNS } from '../src/ramos-comuns.js';
import {
  CNAES_OFICIAIS,
  cnaeOficialExiste,
  cnaesForaDaTabela,
  corrigirCnaeSugerido,
  corrigirCnaesSugeridos,
  descricaoCnaeOficial,
  ErroIaFiltros,
  validarFiltrosDaFrase,
} from '../src/index.js';

describe('tabela oficial de CNAEs do IBGE', () => {
  it('tem 1332 códigos únicos de 7 dígitos', () => {
    expect(CNAES_OFICIAIS).toHaveLength(1332);
    const codigos = CNAES_OFICIAIS.map(([codigo]) => codigo);
    expect(new Set(codigos).size).toBe(1332);
    expect(codigos.every((codigo) => /^\d{7}$/.test(codigo))).toBe(true);
  });

  it('confere existência e devolve a descrição oficial', () => {
    expect(cnaeOficialExiste('8630504')).toBe(true);
    expect(cnaeOficialExiste('8630402')).toBe(false);
    expect(descricaoCnaeOficial('8630504')).toBe('Atividade odontológica');
    expect(descricaoCnaeOficial('8630402')).toBeUndefined();
    expect(cnaesForaDaTabela(['8630504', '8630402', '0000000'])).toEqual(['8630402', '0000000']);
  });
});

describe('RAMOS_COMUNS', () => {
  it('todo código existe, e cada nome leva ao próprio código', () => {
    for (const [codigo, nomes] of Object.entries(RAMOS_COMUNS)) {
      expect(cnaeOficialExiste(codigo), codigo).toBe(true);
      for (const nome of [...nomes, nomes.join(', ')]) {
        expect(corrigirCnaeSugerido({ codigo: '0000000', descricao: nome })?.codigo, nome).toBe(
          codigo,
        );
      }
    }
  });
});

describe('corrigirCnaeSugerido', () => {
  it('troca o código inexistente 8630402 pelo 8630504', () => {
    expect(corrigirCnaeSugerido({ codigo: '8630402', descricao: 'Clínica odontológica' })).toEqual({
      codigo: '8630504',
      descricao: 'Atividade odontológica',
    });
  });

  it('troca o 4789005 de produtos saneantes pelo 4789004 de animais vivos', () => {
    expect(
      corrigirCnaeSugerido({
        codigo: '4789005',
        descricao:
          'Comércio varejista de animais vivos e de artigos e alimentos para animais de estimação',
      }),
    ).toEqual({
      codigo: '4789004',
      descricao:
        'Comércio varejista de animais vivos e de artigos e alimentos para animais de estimação',
    });
  });

  it('troca o 4520006 (borracharia) pelo 4520003 de manutenção elétrica', () => {
    expect(
      corrigirCnaeSugerido({
        codigo: '4520006',
        descricao: 'Serviços de manutenção e reparação elétrica de veículos automotores',
      }),
    ).toEqual({
      codigo: '4520003',
      descricao: 'Serviços de manutenção e reparação elétrica de veículos automotores',
    });
  });

  it('mantém os códigos certos com a descrição oficial em caixa de frase', () => {
    expect(
      corrigirCnaeSugerido({ codigo: '9602501', descricao: 'Cabeleireiros, manicure e pedicure' }),
    ).toEqual({ codigo: '9602501', descricao: 'Cabeleireiros, manicure e pedicure' });
    expect(corrigirCnaeSugerido({ codigo: '6911701', descricao: 'Serviços advocatícios' })).toEqual(
      { codigo: '6911701', descricao: 'Serviços advocatícios' },
    );
    expect(
      corrigirCnaeSugerido({
        codigo: '4721102',
        descricao: 'Padaria e confeitaria com predominância de revenda',
      }),
    ).toEqual({
      codigo: '4721102',
      descricao: 'Padaria e confeitaria com predominância de revenda',
    });
  });

  it('mantém o código que existe quando a IA usa um nome solto', () => {
    for (const [codigo, descricao] of [
      ['4781400', 'Lojas de roupas'],
      ['8630503', 'Clínicas médicas'],
      ['8599604', 'Cursos profissionalizantes'],
      ['4789004', 'Pet shop'],
      ['8630504', 'Clínica odontológica'],
    ] as const) {
      expect(corrigirCnaeSugerido({ codigo, descricao })?.codigo).toBe(codigo);
    }
  });

  // Respostas reais da IA em 2026-12-28: nome certo, código de outra atividade.
  it.each([
    ['4721102', 'Açougue', '4722901'],
    ['4646001', 'Comércio atacadista de embalagens', '4686902'],
    ['4761002', 'Comércio varejista de artigos de embalagens', '4686902'],
    ['4723700', 'Comércio varejista de pescados e frutos do mar', '4722902'],
    ['4781400', 'Comércio varejista de artigos de joalheria', '4783101'],
    ['4781400', 'Comércio varejista de artigos de telefonia e comunicação', '4752100'],
    ['4721102', 'Geladarias e sorveterias', '5611203'],
    ['2221800', 'Fabricação de embalagens plásticas', '2222600'],
    ['8513900', 'Educação infantil - pré-escola', '8512100'],
    ['8531700', 'Ensino médio', '8520100'],
    ['1811301', 'Impressão de material de segurança', '1812100'],
    [
      '4711302',
      'Comércio varejista de mercadorias em geral, com predominância de produtos alimentícios - minimercados, mercearias e armazéns',
      '4712100',
    ],
  ])('troca o %s de "%s" pelo %s', (codigo, descricao, esperado) => {
    expect(corrigirCnaeSugerido({ codigo, descricao })?.codigo).toBe(esperado);
  });

  it('não troca varejo por atacado: sem atividade parecida, descarta', () => {
    expect(
      corrigirCnaeSugerido({
        codigo: '4622300',
        descricao: 'Comércio atacadista de papel e papelão em bruto',
      })?.descricao ?? 'atacadista',
    ).toContain('atacadista');
    expect(
      corrigirCnaeSugerido({ codigo: '4511101', descricao: 'Comércio a varejo de caminhões' }),
    ).toBeUndefined();
  });

  it('sem descrição, mantém o código que existe', () => {
    expect(corrigirCnaeSugerido({ codigo: '5611201', descricao: '' })?.codigo).toBe('5611201');
  });

  it('descarta item sem correspondência e remove código repetido', () => {
    expect(
      corrigirCnaeSugerido({ codigo: '0000000', descricao: 'xyzzy nada disso' }),
    ).toBeUndefined();
    expect(
      corrigirCnaesSugeridos([
        { codigo: '8630402', descricao: 'Clínica odontológica' },
        { codigo: '8630504', descricao: 'Atividade odontológica' },
        { codigo: '0000000', descricao: 'xyzzy nada disso' },
      ]),
    ).toEqual([{ codigo: '8630504', descricao: 'Atividade odontológica' }]);
  });

  it('quando tudo é descartado, validarFiltrosDaFrase usa o erro existente', () => {
    expect(() =>
      validarFiltrosDaFrase({ cnaes: [{ codigo: '0000000', descricao: 'xyzzy nada disso' }] }),
    ).toThrow(new ErroIaFiltros('A IA não sugeriu nenhuma atividade (CNAE) válida para a frase.'));
  });
});
