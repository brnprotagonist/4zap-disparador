import { beforeEach, describe, expect, it, vi } from 'vitest';

interface RespostaFake {
  data: unknown;
  error: { message: string } | null;
}

interface ChamadaFake {
  tabela: string;
  filtros: [string, unknown[]][];
  ordens: [string, unknown][];
  ranges: [number, number][];
}

const chamadas: ChamadaFake[] = [];
const respostas: Record<string, RespostaFake[]> = {};

const ok = (data: unknown): RespostaFake => ({ data, error: null });

function clienteFalso() {
  return {
    from(tabela: string) {
      const chamada: ChamadaFake = { tabela, filtros: [], ordens: [], ranges: [] };
      chamadas.push(chamada);
      const consulta: Record<string, unknown> = {};
      consulta.select = () => consulta;
      for (const filtro of ['eq', 'in', 'gte', 'lt', 'is', 'order']) {
        consulta[filtro] = (...argumentos: unknown[]) => {
          if (filtro === 'order') chamada.ordens.push([argumentos[0] as string, argumentos[1]]);
          else chamada.filtros.push([filtro, argumentos]);
          return consulta;
        };
      }
      consulta.range = (de: number, ate: number) => {
        chamada.ranges.push([de, ate]);
        return consulta;
      };
      consulta.then = (
        resolver: (valor: RespostaFake) => unknown,
        rejeitar: (erro: unknown) => unknown,
      ) => {
        const fila = respostas[tabela] ?? [ok([])];
        const proxima = fila.length > 1 ? fila.shift()! : fila[0]!;
        return Promise.resolve(proxima).then(resolver, rejeitar);
      };
      return consulta;
    },
  };
}

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({ createAdminClient: clienteFalso }));

const { agregarMetricas, obterMetricas } = await import('./metricas');
const { janelaDeDiasEmBrasilia } = await import('./datas');

const CAMPANHAS = [{ id: 'c1', modeloId: 'm1' }];
const MODELOS_MARKETING = [{ id: 'm1', categoria: 'marketing', categoriaAprovada: null }];

beforeEach(() => {
  chamadas.length = 0;
  for (const chave of Object.keys(respostas)) delete respostas[chave];
});

describe('agregarMetricas', () => {
  it.each([
    ['enviada', { enviadas: 1, entregues: 0, lidas: 0, respostas: 0, gasto: 0 }],
    ['entregue', { enviadas: 1, entregues: 1, lidas: 0, respostas: 0, gasto: 32 }],
    ['lida', { enviadas: 1, entregues: 1, lidas: 1, respostas: 0, gasto: 32 }],
    ['respondida', { enviadas: 1, entregues: 1, lidas: 1, respostas: 1, gasto: 32 }],
    ['na_fila', { enviadas: 0, entregues: 0, lidas: 0, respostas: 0, gasto: 0 }],
    ['enviando', { enviadas: 0, entregues: 0, lidas: 0, respostas: 0, gasto: 0 }],
    ['falhou', { enviadas: 0, entregues: 0, lidas: 0, respostas: 0, gasto: 0 }],
    ['cancelada', { enviadas: 0, entregues: 0, lidas: 0, respostas: 0, gasto: 0 }],
    ['incerto', { enviadas: 0, entregues: 0, lidas: 0, respostas: 0, gasto: 0 }],
  ])('conta o status %s corretamente', (status, esperado) => {
    const metricas = agregarMetricas({
      envios: [{ id: 'e1', campanhaId: 'c1', status }],
      campanhas: CAMPANHAS,
      modelos: MODELOS_MARKETING,
      respostas: [],
    });
    expect(metricas).toEqual({
      enviadas: esperado.enviadas,
      entregues: esperado.entregues,
      lidas: esperado.lidas,
      respostas: esperado.respostas,
      gastoCentavos: esperado.gasto,
      custoPorEnvioCentavos: esperado.entregues > 0 ? esperado.gasto : null,
    });
  });

  it('conta respostas distintas por Envio, com ou sem linha de Resposta', () => {
    const metricas = agregarMetricas({
      envios: [
        { id: 'e1', campanhaId: 'c1', status: 'enviada' },
        { id: 'e2', campanhaId: 'c1', status: 'respondida' },
        { id: 'e3', campanhaId: 'c1', status: 'entregue' },
        { id: 'e4', campanhaId: 'c1', status: 'falhou' },
      ],
      campanhas: CAMPANHAS,
      modelos: MODELOS_MARKETING,
      respostas: [
        { envioId: 'e1' },
        { envioId: 'e1' },
        { envioId: 'e2' },
        { envioId: 'e3' },
        { envioId: 'e4' },
        { envioId: 'fora-do-periodo' },
      ],
    });
    expect(metricas.enviadas).toBe(3);
    expect(metricas.entregues).toBe(2);
    expect(metricas.lidas).toBe(1);
    expect(metricas.respostas).toBe(3);
    expect(metricas.gastoCentavos).toBe(64);
    expect(metricas.custoPorEnvioCentavos).toBe(32);
  });

  it('usa a categoria aprovada pela Meta e calcula a média por entregue', () => {
    const metricas = agregarMetricas({
      envios: [
        { id: 'e1', campanhaId: 'c1', status: 'entregue' },
        { id: 'e2', campanhaId: 'c2', status: 'lida' },
        { id: 'e3', campanhaId: 'c3', status: 'respondida' },
      ],
      campanhas: [
        { id: 'c1', modeloId: 'm1' },
        { id: 'c2', modeloId: 'm2' },
        { id: 'c3', modeloId: 'm3' },
      ],
      modelos: [
        { id: 'm1', categoria: 'utilidade', categoriaAprovada: 'marketing' },
        { id: 'm2', categoria: 'utilidade', categoriaAprovada: null },
        { id: 'm3', categoria: 'marketing', categoriaAprovada: null },
      ],
      respostas: [],
    });
    expect(metricas.gastoCentavos).toBe(67.5);
    expect(metricas.custoPorEnvioCentavos).toBe(22.5);
  });

  it('sem entregues, gasto zero e custo por envio nulo', () => {
    const metricas = agregarMetricas({
      envios: [{ id: 'e1', campanhaId: 'c1', status: 'enviada' }],
      campanhas: CAMPANHAS,
      modelos: MODELOS_MARKETING,
      respostas: [],
    });
    expect(metricas.enviadas).toBe(1);
    expect(metricas.gastoCentavos).toBe(0);
    expect(metricas.custoPorEnvioCentavos).toBeNull();
  });
});

describe('janela de Brasília e leitura de obterMetricas', () => {
  it('23h30 e 00h30 de Brasília caem em dias diferentes (UTC-3)', () => {
    const antesDaMeiaNoite = janelaDeDiasEmBrasilia(new Date('2026-12-28T02:30:00Z'), 1);
    expect(antesDaMeiaNoite).toEqual({
      hoje: '2026-12-27',
      inicio: '2026-12-27T00:00:00-03:00',
      fim: '2026-12-28T00:00:00-03:00',
    });
    const depoisDaMeiaNoite = janelaDeDiasEmBrasilia(new Date('2026-12-28T03:30:00Z'), 1);
    expect(depoisDaMeiaNoite.hoje).toBe('2026-12-28');
    expect(depoisDaMeiaNoite.inicio).toBe('2026-12-28T00:00:00-03:00');
    expect(depoisDaMeiaNoite.fim).toBe('2026-12-29T00:00:00-03:00');
  });

  it('7 e 30 dias incluem hoje no cálculo da janela', () => {
    const agora = new Date('2026-12-28T02:30:00Z');
    expect(janelaDeDiasEmBrasilia(agora, 7).inicio).toBe('2026-12-21T00:00:00-03:00');
    expect(janelaDeDiasEmBrasilia(agora, 30).inicio).toBe('2026-11-28T00:00:00-03:00');
  });

  it('consulta envios por conta_id e enviado_em na janela, paginando até o fim', async () => {
    const pagina = Array.from({ length: 1000 }, (_, indice) => ({
      id: `e${indice}`,
      campanha_id: 'c1',
      status: 'enviada',
    }));
    respostas.envios = [
      ok(pagina),
      ok([
        { id: 'e1000', campanha_id: 'c1', status: 'entregue' },
        { id: 'e1001', campanha_id: 'c1', status: 'lida' },
      ]),
    ];
    respostas.campanhas = [ok([{ id: 'c1', modelo_id: 'm1' }])];
    respostas.modelos = [ok([{ id: 'm1', categoria: 'marketing', categoria_aprovada: null }])];
    respostas.respostas = [ok([])];

    const metricas = await obterMetricas('c1', 'hoje', new Date('2026-12-28T02:30:00Z'));

    expect(metricas.enviadas).toBe(1002);
    expect(metricas.entregues).toBe(2);
    expect(metricas.lidas).toBe(1);
    expect(metricas.gastoCentavos).toBe(64);
    const envios = chamadas.filter((chamada) => chamada.tabela === 'envios');
    expect(envios).toHaveLength(2);
    expect(envios[0]!.filtros).toContainEqual(['eq', ['conta_id', 'c1']]);
    expect(envios[0]!.filtros).toContainEqual(['gte', ['enviado_em', '2026-12-27T00:00:00-03:00']]);
    expect(envios[0]!.filtros).toContainEqual(['lt', ['enviado_em', '2026-12-28T00:00:00-03:00']]);
    expect(envios.map((chamada) => chamada.ranges[0])).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
    for (const chamada of chamadas) {
      expect(
        chamada.filtros.some(
          ([nome, argumentos]) =>
            nome === 'eq' && argumentos[0] === 'conta_id' && argumentos[1] === 'c1',
        ),
      ).toBe(true);
    }
  });

  it('consulta respostas dos envios do período filtrando conta_id', async () => {
    respostas.envios = [ok([{ id: 'e1', campanha_id: 'c1', status: 'enviada' }])];
    respostas.campanhas = [ok([{ id: 'c1', modelo_id: 'm1' }])];
    respostas.modelos = [ok([{ id: 'm1', categoria: 'marketing', categoria_aprovada: null }])];
    respostas.respostas = [ok([{ id: 'r1', envio_id: 'e1' }])];

    const metricas = await obterMetricas('c1', '7', new Date('2026-12-28T02:30:00Z'));

    expect(metricas.respostas).toBe(1);
    const consultaRespostas = chamadas.find((chamada) => chamada.tabela === 'respostas');
    expect(consultaRespostas?.filtros).toContainEqual(['eq', ['conta_id', 'c1']]);
    expect(consultaRespostas?.filtros).toContainEqual(['in', ['envio_id', ['e1']]]);
  });

  it('sem envios no período devolve métricas zeradas sem ler as outras tabelas', async () => {
    respostas.envios = [ok([])];
    const metricas = await obterMetricas('c1', 'hoje');
    expect(metricas).toEqual({
      enviadas: 0,
      entregues: 0,
      lidas: 0,
      respostas: 0,
      gastoCentavos: 0,
      custoPorEnvioCentavos: null,
    });
    expect(chamadas.map((chamada) => chamada.tabela)).toEqual(['envios']);
  });

  it('falha de leitura lança com a mensagem do banco', async () => {
    respostas.envios = [{ data: null, error: { message: 'fora do ar' } }];
    await expect(obterMetricas('c1', 'hoje')).rejects.toThrow(/fora do ar/);
  });
});
