import { describe, expect, it } from 'vitest';
import {
  FRASE_SAIDA,
  LIMITE_LEGENDA,
  garantirFraseSaida,
  termosPromocionaisEm,
  validarModelo,
  type EntradaModelo,
} from './validacao.ts';

const entradaBase: EntradaModelo = {
  nome: 'promocoes_outubro',
  categoria: 'marketing',
  imagemUrl: 'https://exemplo.com/foto.jpg',
  legenda: `Conheça nossa linha de embalagens para sua empresa. ${FRASE_SAIDA}`,
};

describe('validarModelo', () => {
  it('aceita marketing com foto, legenda dentro do limite e frase de saída', () => {
    const resultado = validarModelo(entradaBase);
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.valor.categoria).toBe('marketing');
      expect(resultado.valor.balao2).toBeNull();
      expect(resultado.valor.balao3).toBeNull();
    }
  });

  it('recusa legenda acima de 1.024 caracteres', () => {
    const legenda = `${'a'.repeat(LIMITE_LEGENDA + 1 - FRASE_SAIDA.length)} ${FRASE_SAIDA}`;
    const resultado = validarModelo({ ...entradaBase, legenda });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.erros.join(' ')).toContain('1024');
    }
  });

  it('recusa legenda sem a frase discreta de saída no fim', () => {
    const resultado = validarModelo({
      ...entradaBase,
      legenda: 'Texto sem a frase de saída.',
    });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.erros.join(' ')).toContain(FRASE_SAIDA);
    }
  });

  it('garantirFraseSaida acrescenta a frase só quando ela falta', () => {
    expect(garantirFraseSaida('Olá. ')).toBe(`Olá. ${FRASE_SAIDA}`);
    expect(garantirFraseSaida(`Olá. ${FRASE_SAIDA}`)).toBe(`Olá. ${FRASE_SAIDA}`);
  });

  it('recusa marketing disfarçado de utilidade (promoção/oferta como utilidade)', () => {
    const resultado = validarModelo({
      nome: 'pedido_confirmado',
      categoria: 'utilidade',
      imagemUrl: 'https://exemplo.com/foto.jpg',
      legenda: `Promoção imperdível: 50% de desconto, aproveite a oferta! ${FRASE_SAIDA}`,
    });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.erros.join(' ')).toContain('não pode ser utilidade');
      expect(resultado.erros.join(' ')).toContain('marketing');
    }
  });

  it('aceita o mesmo texto promocional como marketing', () => {
    const resultado = validarModelo({
      ...entradaBase,
      legenda: entradaBase.legenda,
    });
    expect(resultado.ok).toBe(true);

    const promocional = validarModelo({
      nome: 'oferta_relampago',
      categoria: 'marketing',
      imagemUrl: 'https://exemplo.com/foto.jpg',
      legenda: `Promoção relâmpago com desconto hoje. ${FRASE_SAIDA}`,
    });
    expect(promocional.ok).toBe(true);
  });

  it('aceita utilidade de assunto de pedido, sem termos promocionais', () => {
    const resultado = validarModelo({
      nome: 'pedido_confirmado',
      categoria: 'utilidade',
      imagemUrl: 'https://exemplo.com/foto.jpg',
      legenda: `Seu pedido foi confirmado e já está em separação. ${FRASE_SAIDA}`,
    });
    expect(resultado.ok).toBe(true);
  });

  it('aplica a regra de utilidade também aos balões extras', () => {
    const resultado = validarModelo({
      nome: 'pedido_confirmado',
      categoria: 'utilidade',
      imagemUrl: 'https://exemplo.com/foto.jpg',
      legenda: `Seu pedido foi confirmado. ${FRASE_SAIDA}`,
      balao2: `Aproveite: compre e ganhe um brinde. ${FRASE_SAIDA}`,
    });
    expect(resultado.ok).toBe(false);
  });

  it('aceita 2º e 3º balões opcionais preenchidos em ordem', () => {
    const resultado = validarModelo({
      ...entradaBase,
      balao2: 'Segundo balão.',
      balao3: 'Terceiro balão.',
    });
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.valor.balao2).toBe('Segundo balão.');
      expect(resultado.valor.balao3).toBe('Terceiro balão.');
    }
  });

  it('recusa 3º balão sem o 2º', () => {
    const resultado = validarModelo({ ...entradaBase, balao3: 'Terceiro balão.' });
    expect(resultado.ok).toBe(false);
  });

  it('recusa foto ausente ou URL inválida e nome fora do padrão', () => {
    expect(validarModelo({ ...entradaBase, imagemUrl: '' }).ok).toBe(false);
    expect(validarModelo({ ...entradaBase, imagemUrl: 'não é url' }).ok).toBe(false);
    expect(validarModelo({ ...entradaBase, nome: 'Nome Com Espaço' }).ok).toBe(false);
  });

  it('recusa modelo com botões', () => {
    const resultado = validarModelo({ ...entradaBase, botoes: [{ tipo: 'url' }] });
    expect(resultado.ok).toBe(false);
    if (!resultado.ok) {
      expect(resultado.erros.join(' ')).toContain('botões');
    }
  });
});

describe('termosPromocionaisEm', () => {
  it('encontra termos com e sem acento, sem distinguir maiúsculas', () => {
    expect(termosPromocionaisEm('GRANDE LIQUIDAÇÃO hoje')).toContain('liquidacao');
    expect(termosPromocionaisEm('Promoção de Natal')).toContain('promocao');
    expect(termosPromocionaisEm('Pedido confirmado, em separação.')).toEqual([]);
  });
});
