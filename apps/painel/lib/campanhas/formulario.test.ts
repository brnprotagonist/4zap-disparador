import { describe, expect, it } from 'vitest';
import { calcularCustoPrevisto, formatarPrecoPorBalao } from './custo';
import {
  AVISO_SO_PRIMEIRO_BALAO,
  DICA_DIAS_UTEIS,
  avisoDoAquecimento,
  calcularPrevisaoDisparo,
  formatarDiaMes,
  listarDiasDeInicio,
  modeloAdmiteBalaoExtra,
  modelosEnviaveis,
  montarPedidoDisparo,
  textoDetalheCusto,
  type EntradaPrevisaoDisparo,
} from './formulario';
import type { OpcaoModelo } from './tipos';

const MODELO_MARKETING: Pick<OpcaoModelo, 'categoria' | 'baloesAprovados'> = {
  categoria: 'marketing',
  baloesAprovados: [1],
};

/** Quarta-feira 2026-12-23, 10h em Brasília (13h UTC). */
const QUARTA_10H = new Date('2026-12-23T13:00:00.000Z');

function entrada(extra: Partial<EntradaPrevisaoDisparo> = {}): EntradaPrevisaoDisparo {
  return {
    modo: 'prog',
    nome: '  Padarias  ',
    listaId: 'l1',
    modeloId: 'm1',
    baloesExtras: [],
    prontas: 250,
    limitePorDia: 120,
    porDia: 80,
    dias: 3,
    total: 40,
    inicioEm: '2026-12-23',
    agora: QUARTA_10H,
    modelo: MODELO_MARKETING,
    ...extra,
  };
}

describe('listarDiasDeInicio', () => {
  it('inclui hoje antes das 17h e pula fim de semana e feriado nacional', () => {
    const opcoes = listarDiasDeInicio(QUARTA_10H, 14);
    expect(opcoes).toHaveLength(14);
    expect(opcoes[0]).toEqual({ dia: '2026-12-23', rotulo: 'qua, 23/12' });
    // 25/12 é Natal: fica de fora.
    expect(opcoes.map((o) => o.dia)).not.toContain('2026-12-25');
    for (const opcao of opcoes) {
      const semana = new Date(`${opcao.dia}T12:00:00Z`).getUTCDay();
      expect(semana).toBeGreaterThanOrEqual(1);
      expect(semana).toBeLessThanOrEqual(5);
    }
    expect(opcoes.some((o) => o.dia === '2026-12-26' || o.dia === '2026-12-27')).toBe(false);
  });

  it('depois das 17h começa no próximo dia útil', () => {
    // Quarta 18h em Brasília (21h UTC).
    const opcoes = listarDiasDeInicio(new Date('2026-12-23T21:00:00.000Z'), 2);
    expect(opcoes[0]?.dia).toBe('2026-12-24');
    expect(opcoes[1]?.dia).toBe('2026-12-28'); // pula Natal e fim de semana
  });

  it('antes das 9h ainda inclui hoje', () => {
    // Quarta 8h em Brasília (11h UTC).
    const opcoes = listarDiasDeInicio(new Date('2026-12-23T11:00:00.000Z'), 1);
    expect(opcoes[0]?.dia).toBe('2026-12-23');
  });

  it('em feriado Nacional começa no próximo dia útil', () => {
    const natal = new Date('2026-12-25T13:00:00.000Z');
    const opcoes = listarDiasDeInicio(natal, 1);
    expect(opcoes[0]?.dia).toBe('2026-12-28');
  });
});

describe('formatarDiaMes', () => {
  it('formata DD/MM e devolve vazio para texto inválido', () => {
    expect(formatarDiaMes('2026-12-21')).toBe('21/12');
    expect(formatarDiaMes('qualquer')).toBe('');
  });
});

describe('modelosEnviaveis', () => {
  it('só devolve os Modelos aprovados', () => {
    const base = {
      categoria: 'marketing' as const,
      categoriaAprovada: 'marketing',
      simulado: false,
      baloesAprovados: [1],
      temBalao2: false,
      temBalao3: false,
    };
    const modelos: OpcaoModelo[] = [
      { ...base, id: 'm1', nome: 'A', status: 'aprovado' },
      { ...base, id: 'm2', nome: 'B', status: 'pendente' },
      { ...base, id: 'm3', nome: 'C', status: 'rejeitado' },
    ];
    expect(modelosEnviaveis(modelos).map((m) => m.id)).toEqual(['m1']);
  });
});

describe('textos do Novo disparo', () => {
  it('preço por balão mantém os 3 decimais da utilidade', () => {
    expect(formatarPrecoPorBalao(3.5)).toBe('R$ 0,035');
    expect(formatarPrecoPorBalao(32)).toBe('R$ 0,32');
  });

  it('detalha o custo por balão, empresas e balões com singular e plural', () => {
    const utilidade = calcularCustoPrevisto({ categoria: 'utilidade', quantidade: 1, baloes: 1 });
    expect(textoDetalheCusto(utilidade)).toBe('R$ 0,035 por balão, 1 empresa, 1 balão');
    const marketing = calcularCustoPrevisto({ categoria: 'marketing', quantidade: 3, baloes: 2 });
    expect(textoDetalheCusto(marketing)).toBe('R$ 0,32 por balão, 3 empresas, 2 balões');
  });

  it('fixa a dica dos dias úteis e o aviso de só o 1º balão', () => {
    expect(DICA_DIAS_UTEIS).toBe('Só dias úteis, das 9h às 17h');
    expect(AVISO_SO_PRIMEIRO_BALAO).toBe(
      'Só o 1º balão pode sair: os outros ainda não têm modelo aprovado próprio.',
    );
  });

  it('só admite balão extra quando o Modelo tem 2º ou 3º aprovado', () => {
    expect(modeloAdmiteBalaoExtra([1])).toBe(false);
    expect(modeloAdmiteBalaoExtra([1, 2])).toBe(true);
    expect(modeloAdmiteBalaoExtra([1, 3])).toBe(true);
  });
});

describe('calcularPrevisaoDisparo', () => {
  it('Programar por dias monta resumo, datas e custo do ritmo', () => {
    const previsao = calcularPrevisaoDisparo(entrada());
    expect(previsao.ok).toBe(true);
    expect(previsao.quantidade).toBe(240);
    expect(previsao.porDia).toBe(80);
    expect(previsao.dias).toBe(3);
    // Começando às 10h de 23/12, os horários já passados do primeiro dia
    // são pulados (70 saem dia 23) e compensados depois: 24, 28 (25 é Natal
    // e 26–27 é fim de semana) e 29/12.
    expect(previsao.primeiroDia).toBe('2026-12-23');
    expect(previsao.ultimoDia).toBe('2026-12-29');
    expect(previsao.resumo).toBe('240 empresas, 80 por dia, 23/12 a 29/12');
    expect(previsao.custoCentavos).toBe(32 * 240);
  });

  it('limita a quantidade de Programar por dias ao que a Lista tem pronto', () => {
    const previsao = calcularPrevisaoDisparo(entrada({ prontas: 100 }));
    expect(previsao.quantidade).toBe(100);
    expect(previsao.custoCentavos).toBe(32 * 100);
    expect(previsao.resumo).toBe('100 empresas, 80 por dia, 23/12 a 24/12');
  });

  it('Disparar uma vez mostra o total, as sobras e o custo', () => {
    const previsao = calcularPrevisaoDisparo(entrada({ modo: 'unico', total: 40, prontas: 100 }));
    expect(previsao.ok).toBe(true);
    expect(previsao.quantidade).toBe(40);
    expect(previsao.porDia).toBe(40);
    expect(previsao.dias).toBe(1);
    // Às 10h de 23/12 cabem 35 dos 40 horários do dia; os 5 restantes vão
    // para o dia útil seguinte, como o servidor agenda.
    expect(previsao.primeiroDia).toBe('2026-12-23');
    expect(previsao.ultimoDia).toBe('2026-12-24');
    expect(previsao.resumo).toBe('40 empresas em 23/12 a 24/12, sobram 60 para depois');
    expect(previsao.custoCentavos).toBe(32 * 40);
  });

  it('multiplica o custo pelos balões aprovados escolhidos', () => {
    const modelo = { categoria: 'marketing' as const, baloesAprovados: [1, 2] };
    const previsao = calcularPrevisaoDisparo(
      entrada({ modo: 'unico', total: 10, modelo, baloesExtras: [2] }),
    );
    expect(previsao.baloes).toEqual([1, 2]);
    expect(previsao.custoCentavos).toBe(32 * 10 * 2);
  });

  it('sem limite no Número, aponta para a aba Número', () => {
    const previsao = calcularPrevisaoDisparo(entrada({ limitePorDia: 0 }));
    expect(previsao.ok).toBe(false);
    expect(previsao.motivo).toBe(
      'Seu número ainda não pode enviar. Veja o que falta na aba Número.',
    );
  });

  it('bloqueia mensagens por dia acima de limitePorDia', () => {
    const previsao = calcularPrevisaoDisparo(entrada({ porDia: 121 }));
    expect(previsao.ok).toBe(false);
    expect(previsao.acimaDoLimite).toBe(true);
    expect(previsao.motivo).toBe('Até 120 por dia no seu número.');
    expect(previsao.custoCentavos).toBeNull();
    expect(previsao.resumo).toBe('');
  });

  it('bloqueia Disparar uma vez com total acima de limitePorDia', () => {
    const previsao = calcularPrevisaoDisparo(entrada({ modo: 'unico', total: 121, prontas: 250 }));
    expect(previsao.ok).toBe(false);
    expect(previsao.acimaDoLimite).toBe(true);
    expect(montarPedidoDisparo(entrada({ modo: 'unico', total: 121, prontas: 250 }))).toBeNull();
  });

  it('desliga o envio enquanto custo e datas não podem ser calculados', () => {
    for (const extra of [
      { porDia: 0 },
      { dias: 0 },
      { dias: 31 },
      { inicioEm: '2026-02-30' },
      { modelo: null },
      { prontas: 0 },
      { listaId: '' },
      { modeloId: '' },
      { limitePorDia: 0 },
    ] satisfies Partial<EntradaPrevisaoDisparo>[]) {
      const previsao = calcularPrevisaoDisparo(entrada(extra));
      expect(previsao.ok).toBe(false);
      expect(previsao.custoCentavos).toBeNull();
      expect(previsao.resumo).toBe('');
    }
    const semTotal = calcularPrevisaoDisparo(entrada({ modo: 'unico', total: Number.NaN }));
    expect(semTotal.ok).toBe(false);
    expect(semTotal.custoCentavos).toBeNull();
  });
});

describe('avisoDoAquecimento', () => {
  const resumoDegrau30 = {
    origem: 'novo' as const,
    dia: 12,
    etapa: { id: 'degraus' as const, dias: '10–14+', titulo: 'Degraus', oQueFazer: '' },
    oQueFazerHoje: '',
    degrau: 30 as const,
    parado: false,
    limiteDiario: 30,
  };

  it('avisa quando o valor válido passa do Degrau do aquecimento', () => {
    expect(avisoDoAquecimento(entrada({ porDia: 40 }), resumoDegrau30)).toMatch(
      /no máximo 30 empresas por dia/,
    );
    expect(avisoDoAquecimento(entrada({ porDia: 20 }), resumoDegrau30)).toBeNull();
    expect(avisoDoAquecimento(entrada({ modo: 'unico', total: 40 }), resumoDegrau30)).toMatch(
      /no máximo 30 empresas por dia/,
    );
  });

  it('não mostra o aviso quando o valor está acima do limite ou é inválido', () => {
    expect(
      avisoDoAquecimento(entrada({ porDia: 121, limitePorDia: 120 }), resumoDegrau30),
    ).toBeNull();
    expect(avisoDoAquecimento(entrada({ porDia: 0 }), resumoDegrau30)).toBeNull();
    expect(avisoDoAquecimento(entrada({ porDia: -5 }), resumoDegrau30)).toBeNull();
    expect(avisoDoAquecimento(entrada({ porDia: 1.5 }), resumoDegrau30)).toBeNull();
    expect(avisoDoAquecimento(entrada({ porDia: Number.NaN }), resumoDegrau30)).toBeNull();
    expect(avisoDoAquecimento(entrada({ porDia: 1, limitePorDia: 0 }), resumoDegrau30)).toBeNull();
    expect(
      avisoDoAquecimento(entrada({ modo: 'unico', total: 121, limitePorDia: 120 }), resumoDegrau30),
    ).toBeNull();
  });
});

describe('montarPedidoDisparo', () => {
  it('Programar por dias envia quantidade, dias e empresasPorDia do resumo', () => {
    const dados = entrada();
    const previsao = calcularPrevisaoDisparo(dados);
    const pedido = montarPedidoDisparo(dados);
    expect(pedido).toEqual({
      nome: 'Padarias',
      listaId: 'l1',
      modeloId: 'm1',
      baloes: [1],
      quantidade: previsao.quantidade,
      dias: 3,
      empresasPorDia: 80,
      inicioEm: '2026-12-23',
    });
  });

  it('Disparar uma vez envia dias=1 e empresasPorDia=quantidade', () => {
    const dados = entrada({ modo: 'unico', total: 40, prontas: 100 });
    const previsao = calcularPrevisaoDisparo(dados);
    const pedido = montarPedidoDisparo(dados);
    expect(pedido).toEqual({
      nome: 'Padarias',
      listaId: 'l1',
      modeloId: 'm1',
      baloes: [1],
      quantidade: 40,
      dias: 1,
      empresasPorDia: 40,
      inicioEm: '2026-12-23',
    });
    expect(pedido?.quantidade).toBe(previsao.quantidade);
    expect(pedido?.empresasPorDia).toBe(previsao.porDia);
  });

  it('não monta pedido quando a previsão está bloqueada', () => {
    expect(montarPedidoDisparo(entrada({ porDia: 121 }))).toBeNull();
    expect(montarPedidoDisparo(entrada({ modelo: null }))).toBeNull();
  });
});
