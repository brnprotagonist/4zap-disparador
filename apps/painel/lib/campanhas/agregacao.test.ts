import { describe, expect, it } from 'vitest';
import {
  agregarEnviosPorCampanha,
  lerTodasAsPaginas,
  montarCampanhasDaConta,
  type EnvioParaAgregar,
} from './agregacao';
import type { StatusEnvio } from './tipos';

const TODOS_OS_STATUS: StatusEnvio[] = [
  'na_fila',
  'enviando',
  'enviada',
  'entregue',
  'lida',
  'respondida',
  'falhou',
  'incerto',
  'cancelada',
];

function envio(indice: number, extra: Partial<EnvioParaAgregar> = {}): EnvioParaAgregar {
  return {
    id: `envio-${String(indice).padStart(5, '0')}`,
    campanha_id: 'c1',
    status: 'na_fila',
    agendado_para: '2026-12-14T15:00:00.000Z',
    ...extra,
  };
}

describe('lerTodasAsPaginas', () => {
  it('junta páginas cheias até a última parcial', async () => {
    const primeira = Array.from({ length: 1000 }, (_, indice) => indice);
    const paginas = [primeira, [1000]];
    const chamadas: Array<[number, number]> = [];
    const linhas = await lerTodasAsPaginas<number>('os números', async (de, ate) => {
      chamadas.push([de, ate]);
      return { data: paginas[chamadas.length - 1] ?? [], error: null };
    });

    expect(linhas).toEqual([...primeira, 1000]);
    expect(chamadas).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it('propaga o erro com a descrição da leitura', async () => {
    await expect(
      lerTodasAsPaginas('os envios', async () => ({ data: null, error: { message: 'boom' } })),
    ).rejects.toThrow('Falha ao ler os envios: boom');
  });
});

describe('agregarEnviosPorCampanha', () => {
  it('conta todos os status e deriva os números da campanha', () => {
    const envios = TODOS_OS_STATUS.map((status, indice) =>
      envio(indice, {
        status,
        agendado_para: `2026-12-${String(14 + indice).padStart(2, '0')}T15:00:00.000Z`,
      }),
    );
    const respostas = [
      { envio_id: 'envio-00005' }, // respondida
      { envio_id: 'envio-00005' }, // mesma Resposta repetida
      { envio_id: 'envio-00003' }, // entregue com Resposta
      { envio_id: 'envio-00003' }, // mesma Resposta repetida
      { envio_id: null },
      { envio_id: 'envio-inexistente' },
    ];

    const agregado = agregarEnviosPorCampanha(envios, respostas).get('c1');

    expect(agregado?.enviosPorStatus).toEqual({
      na_fila: 1,
      enviando: 1,
      enviada: 1,
      entregue: 1,
      lida: 1,
      respondida: 1,
      falhou: 1,
      incerto: 1,
      cancelada: 1,
    });
    expect(agregado?.enviadas).toBe(4);
    expect(agregado?.entregues).toBe(3);
    expect(agregado?.lidas).toBe(2);
    expect(agregado?.respostas).toBe(2);
    expect(agregado?.falhas).toBe(1);
    expect(agregado?.naFila).toBe(1);
    expect(agregado?.incertos).toBe(1);
    expect(agregado?.primeiroDia).toBe('2026-12-14');
    expect(agregado?.ultimoDia).toBe('2026-12-22');
  });

  it('separa por campanha e ignora Resposta de Envio de outra campanha', () => {
    const envios = [
      envio(1, { campanha_id: 'a', status: 'respondida' }),
      envio(2, { campanha_id: 'b', status: 'entregue' }),
    ];
    const respostas = [
      { envio_id: 'envio-00002' },
      { envio_id: 'envio-00002' },
      { envio_id: 'envio-00001' },
    ];

    const mapa = agregarEnviosPorCampanha(envios, respostas);

    expect(mapa.get('a')?.respostas).toBe(1);
    expect(mapa.get('b')?.respostas).toBe(1);
    expect(mapa.get('b')?.enviadas).toBe(1);
    expect(mapa.get('b')?.entregues).toBe(1);
  });

  it('usa o dia de Brasília no primeiroDia e ultimoDia', () => {
    const envios = [
      envio(1, { agendado_para: '2026-12-15T02:00:00.000Z' }), // 14/12 23h em Brasília
      envio(2, { agendado_para: '2026-12-15T03:00:00.000Z' }), // 15/12 0h em Brasília
    ];
    const agregado = agregarEnviosPorCampanha(envios, []).get('c1');
    expect(agregado?.primeiroDia).toBe('2026-12-14');
    expect(agregado?.ultimoDia).toBe('2026-12-15');
  });

  it('agrega mais de 1.000 envios sem perder linhas', () => {
    const envios = Array.from({ length: 1500 }, (_, indice) =>
      envio(indice, {
        campanha_id: indice % 2 === 0 ? 'a' : 'b',
        status: TODOS_OS_STATUS[indice % TODOS_OS_STATUS.length] as StatusEnvio,
        agendado_para: indice === 1499 ? '2026-12-15T03:00:00.000Z' : '2026-12-14T15:00:00.000Z',
      }),
    );
    const respostas = Array.from({ length: 600 }, (_, indice) => ({
      envio_id: `envio-${String(indice).padStart(5, '0')}`,
    }));

    const mapa = agregarEnviosPorCampanha(envios, respostas);
    const totalPorStatus = [...mapa.values()].reduce(
      (total, agregado) =>
        total + Object.values(agregado.enviosPorStatus).reduce((soma, n) => soma + (n ?? 0), 0),
      0,
    );

    expect(mapa.size).toBe(2);
    expect(totalPorStatus).toBe(1500);
    expect(mapa.get('b')?.ultimoDia).toBe('2026-12-15');
  });
});

describe('montarCampanhasDaConta', () => {
  const linhaCampanha = {
    id: 'c1',
    nome: 'Padarias',
    lista_id: 'l1',
    modelo_id: 'm1',
    quantidade: 2,
    dias: 1,
    empresas_por_dia: 2,
    baloes: null,
    status: 'ativa',
    aviso_pausa: null,
    criado_em: '2026-12-14T12:00:00.000Z',
  };

  it('traz os campos novos e mantém os existentes', () => {
    const [campanha] = montarCampanhasDaConta({
      campanhas: [linhaCampanha],
      modelos: [
        { id: 'm1', nome: 'Tabela de dezembro', categoria: 'marketing', categoria_aprovada: null },
      ],
      listas: [{ id: 'l1', nome: 'Padarias SP' }],
      envios: [
        envio(1, { status: 'enviada' }),
        envio(2, { status: 'respondida', agendado_para: '2026-12-15T15:00:00.000Z' }),
      ],
      respostas: [{ envio_id: 'envio-00002' }],
    });

    expect(campanha).toMatchObject({
      id: 'c1',
      nome: 'Padarias',
      listaId: 'l1',
      modeloId: 'm1',
      nomeModelo: 'Tabela de dezembro',
      mensagem: 'Tabela de dezembro',
      lista: 'Padarias SP',
      categoria: 'marketing',
      baloes: [1],
      status: 'ativa',
      avisoPausa: null,
      criadoEm: '2026-12-14T12:00:00.000Z',
      enviosPorStatus: { enviada: 1, respondida: 1 },
      enviadas: 2,
      entregues: 1,
      lidas: 1,
      respostas: 1,
      falhas: 0,
      naFila: 0,
      incertos: 0,
      primeiroDia: '2026-12-14',
      ultimoDia: '2026-12-15',
    });
  });

  it('campanha sem Envios e com Modelo/Lista removidos', () => {
    const [campanha] = montarCampanhasDaConta({
      campanhas: [{ ...linhaCampanha, modelo_id: 'sumiu', lista_id: 'sumiu' }],
      modelos: [],
      listas: [],
      envios: [],
      respostas: [],
    });

    expect(campanha).toMatchObject({
      nomeModelo: '(modelo removido)',
      mensagem: '(modelo removido)',
      lista: '(lista removida)',
      categoria: 'marketing',
      enviosPorStatus: {},
      enviadas: 0,
      entregues: 0,
      lidas: 0,
      respostas: 0,
      falhas: 0,
      naFila: 0,
      incertos: 0,
      primeiroDia: null,
      ultimoDia: null,
    });
  });
});
