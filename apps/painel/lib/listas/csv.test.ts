import { describe, expect, it } from 'vitest';
import { analisarCsv } from './csv.js';

const CABECALHO = 'cnpj,razao_social,celular';

describe('analisarCsv', () => {
  it('normaliza celular para E.164 e aceita só celular', () => {
    const resultado = analisarCsv(
      [CABECALHO, '11222333000181,Empresa Um,(11) 98765-4321'].join('\n'),
    );
    expect(resultado.recusadas).toEqual([]);
    expect(resultado.aceitas).toEqual([
      expect.objectContaining({
        cnpj: '11222333000181',
        razaoSocial: 'Empresa Um',
        celular: '+5511987654321',
        situacao: 'ativa',
        situacaoCodigo: 'ACTIVE',
        ehMei: null,
      }),
    ]);
    expect(resultado.totalLinhas).toBe(1);
  });

  it('recusa telefone fixo com o motivo certo', () => {
    const resultado = analisarCsv([CABECALHO, '11222333000181,Empresa Um,1130000000'].join('\n'));
    expect(resultado.aceitas).toEqual([]);
    expect(resultado.recusadas).toEqual([
      expect.objectContaining({ linha: 2, motivo: 'telefoneFixo' }),
    ]);
  });

  it('recusa telefone inválido com o motivo certo', () => {
    const resultado = analisarCsv([CABECALHO, '11222333000181,Empresa Um,123'].join('\n'));
    expect(resultado.aceitas).toEqual([]);
    expect(resultado.recusadas).toEqual([
      expect.objectContaining({ linha: 2, motivo: 'telefoneInvalido' }),
    ]);
  });

  it('recusa CNPJ ausente ou inválido', () => {
    const resultado = analisarCsv(
      [CABECALHO, '123,Empresa Um,11987654321', ',Empresa Dois,11987654322'].join('\n'),
    );
    expect(resultado.aceitas).toEqual([]);
    expect(resultado.recusadas.map((recusada) => recusada.motivo)).toEqual([
      'cnpjAusenteOuInvalido',
      'cnpjAusenteOuInvalido',
    ]);
    expect(resultado.recusadas.map((recusada) => recusada.linha)).toEqual([2, 3]);
  });

  it('recusa linha sem nome da empresa', () => {
    const resultado = analisarCsv([CABECALHO, '11222333000181,,11987654321'].join('\n'));
    expect(resultado.aceitas).toEqual([]);
    expect(resultado.recusadas).toEqual([
      expect.objectContaining({ linha: 2, motivo: 'nomeAusente' }),
    ]);
  });

  it('recusa CNPJ duplicado no arquivo, mas aceita o telefone repetido em outro CNPJ', () => {
    const resultado = analisarCsv(
      [
        CABECALHO,
        '11222333000181,Empresa Um,11987654321',
        '11222333000181,Empresa Um Repetida,11987654321',
        '37335118000180,Empresa Dois,11987654321',
      ].join('\n'),
    );
    // A segunda linha é duplicada; a terceira entra e a lista limpa corta
    // depois (telefone em vários CNPJs).
    expect(resultado.aceitas.map((empresa) => empresa.cnpj)).toEqual([
      '11222333000181',
      '37335118000180',
    ]);
    expect(resultado.recusadas).toEqual([
      expect.objectContaining({ linha: 3, motivo: 'duplicado' }),
    ]);
  });

  it('marca se a situação veio informada e mantém o padrão quando não veio', () => {
    const semSituacao = analisarCsv(
      [CABECALHO, '11222333000181,Empresa Um,11987654321'].join('\n'),
    );
    expect(semSituacao.aceitas[0]).toMatchObject({
      situacaoCodigo: 'ACTIVE',
      situacao: 'ativa',
      situacaoInformada: false,
    });

    const comSituacao = analisarCsv(
      ['cnpj,razao_social,celular,situacao', '11222333000181,Empresa Um,11987654321,baixada'].join(
        '\n',
      ),
    );
    expect(comSituacao.aceitas[0]).toMatchObject({
      situacaoCodigo: 'BAIXADA',
      situacao: 'baixada',
      situacaoInformada: true,
    });
  });

  it('aceita planilha com ponto e vírgula, cidade/UF e marcação MEI', () => {
    const resultado = analisarCsv(
      [
        'cnpj;razao_social;celular;cidade;uf;mei',
        '11222333000181;Empresa Um;11987654321;São Paulo;sp;sim',
        '37335118000180;Empresa Dois;11971564144;São Paulo;sp;Não',
        '99888777000155;Empresa Três;11981110005;São Paulo;sp;',
      ].join('\n'),
    );
    expect(resultado.aceitas).toEqual([
      expect.objectContaining({
        celular: '+5511987654321',
        cidade: 'São Paulo',
        uf: 'SP',
        ehMei: true,
      }),
      expect.objectContaining({ cnpj: '37335118000180', ehMei: false }),
      expect.objectContaining({ cnpj: '99888777000155', ehMei: null }),
    ]);
  });
});
