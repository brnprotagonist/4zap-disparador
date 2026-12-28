import { describe, expect, it } from 'vitest';
import { OPCOES_TIPO, classificarErros, formatarPrecoPorBalao } from './formulario';
import { FRASE_SAIDA, LIMITE_LEGENDA, validarModelo } from './validacao';

describe('preços e opções de Tipo', () => {
  it('formata centavos fracionados sem arredondar o preço da utilidade', () => {
    expect(formatarPrecoPorBalao(32)).toBe('R$ 0,32');
    expect(formatarPrecoPorBalao(3.5)).toBe('R$ 0,035');
  });

  it('lê os preços de lib/campanhas/custo.ts nas opções do tipo', () => {
    expect(OPCOES_TIPO).toEqual([
      { valor: 'marketing', rotulo: 'Marketing, R$ 0,32' },
      { valor: 'utilidade', rotulo: 'Aviso de pedido, R$ 0,035' },
    ]);
  });
});

describe('classificarErros', () => {
  it('coloca cada erro de validação no campo correspondente', () => {
    const resultado = validarModelo({
      nome: 'Nome Inválido',
      categoria: 'utilidade',
      imagemUrl: '',
      legenda: 'Promoção imperdível',
      balao2: 'x'.repeat(LIMITE_LEGENDA + 1),
      balao3: 'y'.repeat(LIMITE_LEGENDA + 1),
    });
    expect(resultado.ok).toBe(false);
    if (resultado.ok) return;

    const classificados = classificarErros(resultado.erros);
    expect(classificados.campos.nome).toContain('Nome da mensagem inválido');
    expect(classificados.campos.foto).toContain('Foto do cabeçalho obrigatória');
    expect(classificados.campos.texto).toContain(FRASE_SAIDA);
    expect(classificados.campos.balao2).toContain('2º balão');
    expect(classificados.campos.balao3).toContain('3º balão');
    expect(classificados.campos.tipo).toContain('não pode ser utilidade');
  });

  it('mapeia erro de nome duplicado vindo do servidor', () => {
    const { campos, gerais } = classificarErros([
      'duplicate key: já existe uma mensagem com esse nome nesta conta.',
      'Não foi possível guardar o modelo.',
    ]);
    expect(campos.nome).toContain('já existe uma mensagem com esse nome');
    expect(gerais).toEqual(['Não foi possível guardar o modelo.']);
  });

  it('mantém erros desconhecidos no geral e junta erros do mesmo campo', () => {
    const { campos, gerais } = classificarErros([
      'Legenda obrigatória.',
      'Legenda com 2000 caracteres: o máximo é 1024.',
      'Erro inesperado.',
    ]);
    expect(campos.texto).toContain('Legenda obrigatória.');
    expect(campos.texto).toContain('o máximo é 1024');
    expect(gerais).toEqual(['Erro inesperado.']);
  });
});
