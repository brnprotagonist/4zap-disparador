import { describe, expect, it } from 'vitest';
import { filtrosDaFraseParaTexto, textoParaFiltrosDeBusca } from './filtros-formulario.js';

const FILTROS_DA_FRASE = {
  cnaes: [
    { codigo: '1091102', descricao: 'Fabricação de produtos de panificação industrial' },
    {
      codigo: '4729602',
      descricao: 'Comércio varejista de mercadorias em lojas especializadas - padarias',
    },
  ],
  cidades: [
    { nome: 'São Paulo', uf: 'SP' },
    { nome: 'Campinas', uf: 'sp' },
    { nome: 'Curitiba', uf: 'PR' },
  ],
  situacoes: ['ativa'],
};

describe('filtrosDaFraseParaTexto', () => {
  it('preenche CNAEs e cidades com código, descrição, nome e UF', () => {
    const campos = filtrosDaFraseParaTexto(FILTROS_DA_FRASE);

    expect(campos.cnaesTexto).toBe(
      [
        '1091102 - Fabricação de produtos de panificação industrial',
        '4729602 - Comércio varejista de mercadorias em lojas especializadas - padarias',
      ].join('\n'),
    );
    expect(campos.cidadesTexto).toBe('São Paulo;SP\nCampinas;SP\nCuritiba;PR');
    expect(campos.ufsTexto).toBe('SP, PR');
    expect(campos.situacoes).toEqual(['ativa']);
    expect(campos.cnaesTexto).not.toMatch(/^-/m);
    expect(campos.cidadesTexto).not.toMatch(/^;/m);
  });

  it('ignora entradas sem código ou sem nome e filtros ausentes', () => {
    expect(
      filtrosDaFraseParaTexto({ cnaes: ['1091102', { descricao: 'x' }], cidades: [{ uf: 'SP' }] }),
    ).toEqual({ cnaesTexto: '', cidadesTexto: '', ufsTexto: '', situacoes: [] });
    expect(filtrosDaFraseParaTexto(undefined)).toEqual({
      cnaesTexto: '',
      cidadesTexto: '',
      ufsTexto: '',
      situacoes: [],
    });
  });
});

describe('textoParaFiltrosDeBusca', () => {
  it('a frase convertida vira uma busca válida com CNAEs e cidades', () => {
    const campos = filtrosDaFraseParaTexto(FILTROS_DA_FRASE);

    expect(textoParaFiltrosDeBusca(campos)).toEqual({
      cnaes: ['1091102', '4729602'],
      cidades: ['São Paulo', 'Campinas', 'Curitiba'],
      ufs: ['SP', 'PR'],
    });
  });

  it('aceita os campos editados à mão', () => {
    expect(
      textoParaFiltrosDeBusca({
        cnaesTexto: '1091-1/02\n\n4729602 - Padarias 24h\n123',
        cidadesTexto: ' Santos ; SP \n',
        ufsTexto: 'sp rj,MG',
      }),
    ).toEqual({ cnaes: ['1091102', '4729602'], cidades: ['Santos'], ufs: ['SP', 'RJ', 'MG'] });
  });
});
