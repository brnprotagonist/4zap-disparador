import { describe, expect, it } from 'vitest';
import {
  contarConversas,
  dataHoraCurtaEmBrasilia,
  filtrarConversas,
  linhaDeAvisoPausa,
  montarConversas,
  montarItensDaConversa,
  normalizarParaBusca,
  podeMarcarComoLida,
  rotuloClassificacao,
  rotuloDataListaRespostas,
} from './conversas';
import type { RespostaGuardada } from './tipos';

function resposta(parcial: Partial<RespostaGuardada> & { id: string }): RespostaGuardada {
  return {
    telefoneE164: '+5511999999999',
    razaoSocial: 'Café Aurora',
    texto: 'Bom dia',
    tipoMensagem: 'text',
    nomeCampanha: 'Padarias',
    classificacao: null,
    custoIaUsd: null,
    recebidaEm: '2026-12-27T15:00:00Z',
    lidaEm: null,
    campanha: 'Padarias',
    mensagem: 'Tabela de dezembro',
    mensagemEnviada: 'Oi! Posso mandar a tabela?',
    enviadaEm: '2026-12-27T14:00:00Z',
    bloqueada: false,
    ...parcial,
  };
}

describe('montarConversas', () => {
  it('agrupa respostas do mesmo telefone numa conversa em ordem cronológica', () => {
    const conversas = montarConversas([
      resposta({
        id: 'r1',
        recebidaEm: '2026-12-27T15:00:00Z',
        texto: 'Primeira',
        razaoSocial: 'Café Aurora',
      }),
      resposta({
        id: 'r2',
        recebidaEm: '2026-12-27T16:00:00Z',
        texto: 'Segunda',
        lidaEm: '2026-12-27T16:05:00Z',
      }),
      resposta({
        id: 'r3',
        telefoneE164: '+5511988888888',
        razaoSocial: 'Doceria Dona Zefa',
        recebidaEm: '2026-12-27T15:30:00Z',
      }),
    ]);

    expect(conversas).toHaveLength(2);
    expect(conversas[0]?.empresa).toBe('Café Aurora');
    expect(conversas[0]?.respostas.map((item) => item.id)).toEqual(['r1', 'r2']);
    expect(conversas[0]?.ultima.id).toBe('r2');
    expect(conversas[0]?.telefoneMascarado).toBe('(11) 9••••-9999');
    expect(conversas[1]?.empresa).toBe('Doceria Dona Zefa');
    expect(conversas[1]?.telefoneMascarado).toBe('(11) 9••••-8888');
  });

  it('marca como nova enquanto houver resposta sem lidaEm, respeitando lidas locais', () => {
    const respostaNova = resposta({ id: 'r1', lidaEm: null });
    const respostaLida = resposta({ id: 'r1', lidaEm: '2026-12-27T16:00:00Z' });

    expect(montarConversas([respostaNova])[0]?.nova).toBe(true);
    expect(montarConversas([respostaLida])[0]?.nova).toBe(false);
    expect(montarConversas([respostaNova], new Set(['r1']))[0]?.nova).toBe(false);
    expect(montarConversas([respostaNova])[0]?.naoLidas).toBe(1);
  });

  it('marca saída por bloqueio ou por classificação de recusa', () => {
    const bloqueada = montarConversas([resposta({ id: 'r1', bloqueada: true })])[0];
    const recusa = montarConversas([resposta({ id: 'r1', classificacao: 'sair' })])[0];
    const comum = montarConversas([resposta({ id: 'r1', classificacao: 'outro' })])[0];

    expect(bloqueada?.saiu).toBe(true);
    expect(bloqueada?.bloqueada).toBe(true);
    expect(recusa?.saiu).toBe(true);
    expect(recusa?.bloqueada).toBe(false);
    expect(comum?.saiu).toBe(false);
  });

  it('usa os últimos valores preenchidos de campanha, mensagem e empresa', () => {
    const conversa = montarConversas([
      resposta({
        id: 'r1',
        razaoSocial: 'Café Aurora',
        campanha: null,
        mensagem: null,
        classificacao: 'parar',
      }),
      resposta({
        id: 'r2',
        razaoSocial: '   ',
        campanha: 'Caixas de Natal',
        mensagem: 'Caixas de Natal',
        classificacao: null,
      }),
    ])[0];

    expect(conversa?.empresa).toBe('Café Aurora');
    expect(conversa?.campanha).toBe('Caixas de Natal');
    expect(conversa?.mensagem).toBe('Caixas de Natal');
    expect(conversa?.classificacao).toBe('parar');
    expect(conversa?.saiu).toBe(true);
  });
});

describe('busca e chips', () => {
  const conversas = montarConversas([
    resposta({
      id: 'r1',
      telefoneE164: '+5511911111111',
      razaoSocial: 'Confeitaria Três Fornos',
      texto: 'Manda a tabela por favor',
      lidaEm: null,
      classificacao: 'outro',
    }),
    resposta({
      id: 'r2',
      telefoneE164: '+5511922222222',
      razaoSocial: 'Padaria Pão da Praça',
      texto: 'Sair',
      lidaEm: '2026-12-27T16:00:00Z',
      classificacao: 'sair',
    }),
    resposta({
      id: 'r3',
      telefoneE164: '+5511933333333',
      razaoSocial: 'Café Dois Irmãos',
      texto: 'Qual o pedido mínimo?',
      lidaEm: '2026-12-27T16:00:00Z',
      bloqueada: true,
    }),
    resposta({
      id: 'r4',
      telefoneE164: '+5511944444444',
      razaoSocial: 'Doceria Dona Zefa',
      texto: 'Entrega em Guarulhos?',
      lidaEm: '2026-12-27T16:00:00Z',
    }),
  ]);

  it('conta Todas, Novas e Saíram por conversa', () => {
    expect(contarConversas(conversas)).toEqual({ todas: 4, novas: 1, sairam: 2 });
  });

  it('busca sem acentos na empresa ou no texto', () => {
    expect(normalizarParaBusca('Confeitaria Três Fornos')).toBe('confeitaria tres fornos');
    expect(filtrarConversas(conversas, 'tres fornos', 'todas')).toHaveLength(1);
    expect(filtrarConversas(conversas, 'CONFEITARIA', 'todas')[0]?.empresa).toBe(
      'Confeitaria Três Fornos',
    );
    expect(filtrarConversas(conversas, 'guarulhos', 'todas')[0]?.empresa).toBe('Doceria Dona Zefa');
    expect(filtrarConversas(conversas, 'nao existe', 'todas')).toHaveLength(0);
  });

  it('combina busca com os chips Novas e Saíram', () => {
    expect(filtrarConversas(conversas, '', 'novas').map((c) => c.empresa)).toEqual([
      'Confeitaria Três Fornos',
    ]);
    expect(filtrarConversas(conversas, '', 'sairam').map((c) => c.empresa)).toEqual([
      'Padaria Pão da Praça',
      'Café Dois Irmãos',
    ]);
    expect(filtrarConversas(conversas, 'sair', 'sairam').map((c) => c.empresa)).toEqual([
      'Padaria Pão da Praça',
    ]);
  });
});

describe('classificação e itens da conversa', () => {
  it('só marca como lida a conversa aberta no painel de conversa', () => {
    expect(podeMarcarComoLida(false, 'list')).toBe(false);
    expect(podeMarcarComoLida(true, 'list')).toBe(false);
    expect(podeMarcarComoLida(true, 'details')).toBe(false);
    expect(podeMarcarComoLida(true, 'chat')).toBe(true);
  });

  it('monta o aviso de pausa em uma linha por Campanha', () => {
    expect(
      linhaDeAvisoPausa({
        campanhaId: 'c1',
        nomeCampanha: 'Padarias',
        aviso: 'Pausada automaticamente: qualidade amarela no Número (exemplo fictício).',
        codigoErro: 131049,
        pausaEm: null,
      }),
    ).toBe(
      'Padarias (erro 131049): Pausada automaticamente: qualidade amarela no Número (exemplo fictício).',
    );
  });

  it('mostra a classificação com rótulo legível, não o valor cru', () => {
    expect(rotuloClassificacao(null)).toBe('Aguardando classificação');
    expect(rotuloClassificacao('outro')).toBe('Outro');
    expect(rotuloClassificacao('sair')).toBe('Sair');
    expect(rotuloClassificacao('parar')).toBe('Parar');
    expect(rotuloClassificacao('nao_tenho_interesse')).toBe('Não tenho interesse');
  });

  it('mostra a data do painel lateral sem segundos, em Brasília', () => {
    expect(dataHoraCurtaEmBrasilia('2026-12-18T18:54:30Z')).toBe('18/12/2026, 15h54');
    expect(dataHoraCurtaEmBrasilia('2026-12-28T02:05:00Z')).toBe('27/12/2026, 23h05');
    expect(dataHoraCurtaEmBrasilia(null)).toBe('—');
    expect(dataHoraCurtaEmBrasilia('data inválida')).toBe('—');
  });
});

describe('data curta da lista de Respostas', () => {
  const hoje = '2026-12-28';

  it('hoje mostra a hora de Brasília', () => {
    expect(rotuloDataListaRespostas('2026-12-28T18:54:00Z', hoje)).toBe('15h54');
  });

  it('ontem mostra "ontem", inclusive no limite do fuso', () => {
    expect(rotuloDataListaRespostas('2026-12-27T18:00:00Z', hoje)).toBe('ontem');
    // 01:00 UTC do dia 28 ainda é 22:00 do dia 27 em São Paulo.
    expect(rotuloDataListaRespostas('2026-12-28T01:00:00Z', hoje)).toBe('ontem');
  });

  it('mais antigo mostra dia/mês no mesmo ano e dia/mês/ano em outro ano', () => {
    expect(rotuloDataListaRespostas('2026-12-18T18:00:00Z', hoje)).toBe('18/12');
    expect(rotuloDataListaRespostas('2025-12-18T18:00:00Z', hoje)).toBe('18/12/25');
    expect(rotuloDataListaRespostas('data inválida', hoje)).toBe('—');
  });

  it('separa dia, nossa mensagem e resposta com separador de dia', () => {
    const itens = montarItensDaConversa(
      [
        resposta({
          id: 'r1',
          enviadaEm: '2026-12-26T14:00:00Z',
          recebidaEm: '2026-12-26T14:10:00Z',
          mensagemEnviada: 'Mensagem de ontem',
          texto: 'Resposta de ontem',
        }),
        resposta({
          id: 'r2',
          enviadaEm: '2026-12-27T14:00:00Z',
          recebidaEm: '2026-12-27T14:10:00Z',
          mensagemEnviada: 'Mensagem de hoje',
          texto: '',
        }),
      ],
      '2026-12-27',
    );

    expect(itens.map((item) => (item.tipo === 'dia' ? `dia:${item.rotulo}` : item.tipo))).toEqual([
      'dia:Ontem',
      'enviada',
      'recebida',
      'dia:Hoje',
      'enviada',
      'recebida',
    ]);
    expect(itens[1]).toMatchObject({ texto: 'Mensagem de ontem', horario: '11h00' });
    expect(itens[5]).toMatchObject({ texto: '(sem texto)', horario: '11h10' });
  });
});
