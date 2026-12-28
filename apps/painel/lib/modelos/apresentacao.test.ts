import { describe, expect, it } from 'vitest';
import {
  MENSAGEM_FOTO_NAO_ABRIU,
  apresentarStatus,
  baloesDaPrevia,
  categoriaFoiReclassificada,
  fotoImpedeEnvio,
  mensagemFotoPendente,
  rotuloCategoria,
  textoPareceOferta,
} from './apresentacao';
import { FRASE_SAIDA } from './validacao';

describe('apresentarStatus', () => {
  it('mapeia só os status reais do Modelo com tom adequado', () => {
    expect(apresentarStatus('aprovado')).toEqual({ rotulo: 'Aprovada', tom: 'sucesso' });
    expect(apresentarStatus('pendente')).toEqual({ rotulo: 'Em análise', tom: 'info' });
    expect(apresentarStatus('reprovado')).toEqual({ rotulo: 'Recusada', tom: 'perigo' });
    expect(apresentarStatus('desconhecido')).toEqual({ rotulo: 'Pausada', tom: 'aviso' });
  });
});

describe('rotuloCategoria e reclassificação', () => {
  it('traduz as categorias conhecidas e aceita nulo', () => {
    expect(rotuloCategoria('marketing')).toBe('Marketing');
    expect(rotuloCategoria('utilidade')).toBe('Utilidade');
    expect(rotuloCategoria('autenticacao')).toBe('Autenticação');
    expect(rotuloCategoria('desconhecida')).toBe('Desconhecida');
    expect(rotuloCategoria(null)).toBe('—');
  });

  it('detecta quando a Meta aprovou categoria diferente da escolhida', () => {
    expect(
      categoriaFoiReclassificada({ categoria: 'utilidade', categoriaAprovada: 'marketing' }),
    ).toBe(true);
    expect(
      categoriaFoiReclassificada({ categoria: 'marketing', categoriaAprovada: 'marketing' }),
    ).toBe(false);
    expect(categoriaFoiReclassificada({ categoria: 'utilidade', categoriaAprovada: null })).toBe(
      false,
    );
    expect(
      categoriaFoiReclassificada({ categoria: 'marketing', categoriaAprovada: 'desconhecida' }),
    ).toBe(false);
  });
});

describe('baloesDaPrevia', () => {
  it('põe a foto e a frase de saída no 1º balão e inclui extras preenchidos', () => {
    const baloes = baloesDaPrevia({
      imagemUrl: ' https://exemplo.com/foto.jpg ',
      legenda: 'Olá',
      balao2: 'Segundo.',
      balao3: 'Terceiro.',
    });
    expect(baloes).toEqual([
      { texto: `Olá ${FRASE_SAIDA}`, imagemUrl: 'https://exemplo.com/foto.jpg' },
      { texto: 'Segundo.', imagemUrl: null },
      { texto: 'Terceiro.', imagemUrl: null },
    ]);
  });

  it('não duplica a frase de saída e ignora extras vazios', () => {
    const baloes = baloesDaPrevia({
      imagemUrl: '',
      legenda: `Olá ${FRASE_SAIDA}`,
      balao2: '   ',
      balao3: null,
    });
    expect(baloes).toEqual([{ texto: `Olá ${FRASE_SAIDA}`, imagemUrl: null }]);
  });

  it('mantém o primeiro balão vazio quando a legenda ainda não foi escrita', () => {
    expect(baloesDaPrevia({ imagemUrl: 'https://x.test/f.jpg', legenda: '  ' })).toEqual([
      { texto: '', imagemUrl: 'https://x.test/f.jpg' },
    ]);
  });
});

describe('checagem da foto da prévia', () => {
  it('impede o envio enquanto a foto carrega ou falhou ao abrir', () => {
    expect(fotoImpedeEnvio('carregando')).toBe(true);
    expect(fotoImpedeEnvio('erro')).toBe(true);
    expect(fotoImpedeEnvio('carregada')).toBe(false);
    expect(fotoImpedeEnvio('sem-url')).toBe(false);
  });

  it('mostra o erro do campo só quando há URL pendente ou quebrada', () => {
    expect(mensagemFotoPendente('https://exemplo.com/foto.jpg', 'carregando')).toBe(
      MENSAGEM_FOTO_NAO_ABRIU,
    );
    expect(mensagemFotoPendente('  https://exemplo.com/foto.jpg ', 'erro')).toBe(
      MENSAGEM_FOTO_NAO_ABRIU,
    );
    expect(mensagemFotoPendente('https://exemplo.com/nao-existe.jpg', 'erro')).toBe(
      MENSAGEM_FOTO_NAO_ABRIU,
    );
    expect(mensagemFotoPendente('https://exemplo.com/foto.jpg', 'carregada')).toBeUndefined();
    expect(mensagemFotoPendente('', 'sem-url')).toBeUndefined();
    expect(MENSAGEM_FOTO_NAO_ABRIU).toBe(
      'A foto não abriu. Confira o link: ele precisa ser público e terminar numa imagem.',
    );
  });
});

describe('textoPareceOferta', () => {
  it('só acusa oferta quando o tipo é utilidade', () => {
    expect(textoPareceOferta('utilidade', ['Promoção imperdível'])).toBe(true);
    expect(textoPareceOferta('marketing', ['Promoção imperdível'])).toBe(false);
    expect(textoPareceOferta('utilidade', ['Pedido confirmado.'])).toBe(false);
  });
});
