import { describe, expect, it } from 'vitest';
import {
  acumularEmpresas,
  formatarCustoIa,
  formatarQuantidadeEmpresas,
  formatarUsoCnpja,
  lerFiltrosDaFrase,
  lerListaSalva,
  lerResultadoBusca,
  lerUsoCnpja,
  resumoDoFiltro,
  ROTULOS_SITUACAO,
  SITUACOES_DISPONIVEIS,
  type EmpresaResultado,
} from './respostas.js';

const USO = {
  requisicoes: 3,
  consultasCacheEstimadas: 2,
  limiteRequisicoesPorSegundo: 1,
  cotaCacheMensalPlanoFree: 100,
  cotaTempoRealMensalPlanoFree: 10,
  saldoOficial: 'Saldo oficial: 5 consultas.',
};

describe('lerFiltrosDaFrase', () => {
  it('lê filtros estruturados e o custo estimado da conversão', () => {
    const resultado = lerFiltrosDaFrase({
      filtros: {
        cnaes: [{ codigo: '1091102', descricao: 'Panificação' }],
        cidades: [{ nome: 'Campinas', uf: 'sp' }],
        situacoes: ['ativa'],
      },
      custoEstimadoUsd: 0.000123,
    });

    expect(resultado.campos).toEqual({
      cnaesTexto: '1091102 - Panificação',
      cidadesTexto: 'Campinas;SP',
      ufsTexto: 'SP',
      situacoes: ['ativa'],
    });
    expect(resultado.custoIa).toBe(0.000123);
  });

  it('tolera resposta sem filtros ou com custo inválido', () => {
    expect(lerFiltrosDaFrase({ filtros: {}, custoEstimadoUsd: 'x' })).toEqual({
      campos: { cnaesTexto: '', cidadesTexto: '', ufsTexto: '', situacoes: [] },
    });
    expect(lerFiltrosDaFrase(undefined).campos.cnaesTexto).toBe('');
  });
});

describe('lerUsoCnpja e formatarUsoCnpja', () => {
  it('lê o uso do CNPJá e mostra uma frase simples com buscas e plano', () => {
    const uso = lerUsoCnpja(USO);
    expect(uso).toEqual(USO);
    const linha = formatarUsoCnpja(uso);
    expect(linha).toBe('Buscas nesta sessão: 3. O plano grátis traz até 1.000 empresas por mês.');
    expect(linha).not.toContain('requisição(ões)');
    expect(linha).not.toContain('consultas em cache');
    expect(linha).not.toContain('\n');
  });

  it('usa o singular quando houve uma busca só', () => {
    expect(formatarUsoCnpja({ ...USO, requisicoes: 1 })).toBe(
      'Busca nesta sessão: 1. O plano grátis traz até 1.000 empresas por mês.',
    );
  });

  it('mostra carregando quando o uso ainda não chegou', () => {
    expect(lerUsoCnpja(null)).toBeUndefined();
    expect(lerUsoCnpja([])).toBeUndefined();
    expect(formatarUsoCnpja(undefined)).toContain('Carregando o uso…');
  });
});

describe('lerResultadoBusca', () => {
  it('lê empresas, total e uso; total ausente cai no tamanho da lista', () => {
    const empresa = {
      cnpj: '11222333000181',
      razaoSocial: 'Padaria Exemplo',
      atividadeCodigo: '1091102',
      atividadeDescricao: 'Panificação',
      cidade: 'Campinas',
      uf: 'SP',
      situacaoCodigo: '2',
      situacao: 'ativa',
      celular: '+5519987654321',
      ehMei: false,
    };
    const resultado = lerResultadoBusca({ empresas: [empresa], total: 7, uso: USO });
    expect(resultado.empresas).toEqual([empresa]);
    expect(resultado.total).toBe(7);
    expect(resultado.uso).toEqual(USO);

    expect(lerResultadoBusca({ empresas: [empresa] })).toEqual({
      empresas: [empresa],
      total: 1,
    });
    expect(lerResultadoBusca(undefined)).toEqual({ empresas: [], total: 0 });
  });

  it('lê o nextCursor só quando vem como texto e o omite quando vazio', () => {
    expect(lerResultadoBusca({ empresas: [], total: 610, nextCursor: 'abc123' }).nextCursor).toBe(
      'abc123',
    );
    expect(lerResultadoBusca({ empresas: [], total: 610, nextCursor: '' })).toEqual({
      empresas: [],
      total: 610,
    });
    expect(lerResultadoBusca({ empresas: [], total: 610, nextCursor: null })).toEqual({
      empresas: [],
      total: 610,
    });
  });
});

describe('acumularEmpresas', () => {
  const empresa = (cnpj: string): EmpresaResultado => ({
    cnpj,
    razaoSocial: `Empresa ${cnpj}`,
    atividadeCodigo: '1091102',
    atividadeDescricao: 'Panificação',
    cidade: 'Campinas',
    uf: 'SP',
    situacaoCodigo: 'ACTIVE',
    situacao: 'ativa',
    ehMei: false,
  });

  it('acrescenta as novas ao fim sem repetir CNPJ', () => {
    const atuais = [empresa('1'), empresa('2')];
    const novas = [empresa('2'), empresa('3'), empresa('3'), empresa('4')];
    expect(acumularEmpresas(atuais, novas).map((e) => e.cnpj)).toEqual(['1', '2', '3', '4']);
  });

  it('mantém a lista atual quando a página nova só repete CNPJs', () => {
    const atuais = [empresa('1')];
    expect(acumularEmpresas(atuais, [empresa('1')]).map((e) => e.cnpj)).toEqual(['1']);
    expect(acumularEmpresas(atuais, [])).toEqual(atuais);
  });
});

describe('lerListaSalva', () => {
  it('usa o id devolvido por /api/empresas/salvar e mantém nome e quantidade', () => {
    expect(
      lerListaSalva({ id: 'l1', listaId: 'l1', nome: 'Padarias', quantidade: 3 }, 'Enviado', 2),
    ).toEqual({ id: 'l1', nome: 'Padarias', quantidade: 3 });
  });

  it('aceita resposta antiga só com listaId e cai nos valores enviados', () => {
    expect(lerListaSalva({ listaId: 'l2', nome: 'Padarias' }, 'Enviado', 2)).toEqual({
      id: 'l2',
      nome: 'Padarias',
      quantidade: 2,
    });
    expect(lerListaSalva({ id: 'l3' }, 'Enviado', 4)).toEqual({
      id: 'l3',
      nome: 'Enviado',
      quantidade: 4,
    });
  });

  it('falha quando a resposta não traz id de lista', () => {
    expect(() => lerListaSalva({ nome: 'Lista', quantidade: 1 }, 'Lista', 1)).toThrow(/id/);
  });
});

describe('rótulos e resumos', () => {
  it('pluraliza a quantidade de empresas', () => {
    expect(formatarQuantidadeEmpresas(1)).toBe('1 empresa');
    expect(formatarQuantidadeEmpresas(24)).toBe('24 empresas');
  });

  it('formata o custo da IA com seis casas', () => {
    expect(formatarCustoIa(0.0012)).toBe('Custo estimado desta conversão: US$ 0.001200');
  });

  it('usa a frase como resumo e, sem frase, resume os filtros editados', () => {
    expect(resumoDoFiltro('  Padarias em Campinas ', { cnaesTexto: '', cidadesTexto: '' })).toBe(
      'Padarias em Campinas',
    );
    expect(
      resumoDoFiltro('', { cnaesTexto: '1091102 - Panificação', cidadesTexto: 'Campinas;SP' }),
    ).toBe('Campinas;SP (+1)');
    expect(resumoDoFiltro('', { cnaesTexto: '', cidadesTexto: '' })).toBe('Filtros selecionados');
  });

  it('lista as situações filtráveis, sem a desconhecida', () => {
    expect(SITUACOES_DISPONIVEIS).toEqual(['ativa', 'suspensa', 'inapta', 'baixada', 'nula']);
    expect(ROTULOS_SITUACAO.ativa).toBe('Ativa');
  });
});
