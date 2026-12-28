import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Linha = Record<string, unknown>;

/** PostgREST com `max_rows` = 1.000: nenhuma resposta passa disso, peça o que pedir. */
const MAX_ROWS = 1000;

interface Chamada {
  tabela: string;
  colunas?: string;
  filtrosEq: Array<[string, unknown]>;
  filtrosIn: Record<string, readonly unknown[]>;
  ordens: Array<{ coluna: string; ascending: boolean }>;
  range?: [number, number];
  inserindo: boolean;
}

const tabelas: Record<string, Linha[]> = {};
const inseridos: Record<string, Linha[]> = {};
const chamadas: Chamada[] = [];
let contadorCampanhas = 0;

function clienteFalso() {
  return {
    from(tabela: string) {
      const chamada: Chamada = {
        tabela,
        filtrosEq: [],
        filtrosIn: {},
        ordens: [],
        inserindo: false,
      };
      chamadas.push(chamada);
      const filtros: Array<(linha: Linha) => boolean> = [];
      let linhasInseridas: Linha[] = [];

      function aplicar(linhas: Linha[]): Linha[] {
        let resultado = linhas.filter((linha) => filtros.every((filtro) => filtro(linha)));
        for (const ordem of [...chamada.ordens].reverse()) {
          const { coluna, ascending } = ordem;
          resultado = [...resultado].sort((a, b) => {
            const comparacao = String(a[coluna] ?? '').localeCompare(String(b[coluna] ?? ''));
            return ascending ? comparacao : -comparacao;
          });
        }
        return resultado;
      }

      const builder = {
        select(colunas?: string) {
          if (colunas !== undefined) chamada.colunas = colunas;
          return builder;
        },
        eq(coluna: string, valor: unknown) {
          chamada.filtrosEq.push([coluna, valor]);
          filtros.push((linha) => linha[coluna] === valor);
          return builder;
        },
        in(coluna: string, valores: readonly unknown[]) {
          chamada.filtrosIn[coluna] = valores;
          filtros.push((linha) => valores.includes(linha[coluna]));
          return builder;
        },
        order(coluna: string, opcoes?: { ascending?: boolean }) {
          chamada.ordens.push({ coluna, ascending: opcoes?.ascending !== false });
          return builder;
        },
        range(de: number, ate: number) {
          chamada.range = [de, ate];
          return builder;
        },
        insert(valor: Linha | Linha[]) {
          chamada.inserindo = true;
          linhasInseridas = (Array.isArray(valor) ? valor : [valor]).map((linha) => ({ ...linha }));
          if (tabela === 'campanhas') {
            contadorCampanhas += 1;
            for (const linha of linhasInseridas) {
              if (linha.id === undefined) linha.id = `campanha-${contadorCampanhas}`;
            }
          }
          inseridos[tabela] = [...(inseridos[tabela] ?? []), ...linhasInseridas];
          return builder;
        },
        single: async () => {
          if (chamada.inserindo) {
            const primeira = linhasInseridas[0];
            if (!primeira) return { data: null, error: { message: 'Nada inserido.' } };
            return { data: primeira, error: null };
          }
          const linhas = aplicar(tabelas[tabela] ?? []);
          return linhas[0]
            ? { data: linhas[0], error: null }
            : { data: null, error: { message: 'Nenhuma linha.' } };
        },
        maybeSingle: async () => {
          const linhas = aplicar(tabelas[tabela] ?? []);
          return { data: linhas[0] ?? null, error: null };
        },
        then<TResult1 = { data: Linha[] | null; error: { message: string } | null }>(
          aoResolver?:
            | ((valor: {
                data: Linha[] | null;
                error: { message: string } | null;
              }) => TResult1 | PromiseLike<TResult1>)
            | null,
          aoRejeitar?: ((motivo: unknown) => unknown) | null,
        ) {
          let resultado: { data: Linha[] | null; error: { message: string } | null };
          if (chamada.inserindo) {
            resultado = { data: null, error: null };
          } else {
            const linhas = aplicar(tabelas[tabela] ?? []);
            const [de, ate] = chamada.range ?? [0, linhas.length - 1];
            const data = linhas.slice(de, Math.min(ate + 1, de + MAX_ROWS));
            resultado = { data, error: null };
          }
          return Promise.resolve(resultado).then(aoResolver, aoRejeitar);
        },
      };
      return builder;
    },
  };
}

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({ createAdminClient: clienteFalso }));
vi.mock('@/lib/listas/lista-limpa', async () => await import('../listas/lista-limpa'));
const { obterCanalEModo } = vi.hoisted(() => ({
  obterCanalEModo: vi.fn(() => ({ canal: null, modo: 'sandbox' as const })),
}));
vi.mock('@/lib/modelos/canal-servidor', () => ({ obterCanalEModo }));
const contextoListaLimpaFalso = vi.hoisted(() => ({
  atual: {
    telefonesRecentes90Dias: new Set<string>(),
    empresasRecentes90Dias: new Set<string>(),
    naoAceitouContato: new Set<string>(),
    empresasNaoAceitouContato: new Set<string>(),
  },
}));
vi.mock('@/lib/listas/servidor', () => ({
  listarListasDaConta: vi.fn(),
  obterContextoListaLimpa: vi.fn(async () => contextoListaLimpaFalso.atual),
}));

const { criarCampanha, lerLimitePorDiaDaConta, listarCampanhasDaConta } =
  await import('./servidor');

const AGORA = new Date('2026-12-14T15:00:00.000Z');

function limparEstado() {
  for (const chave of Object.keys(tabelas)) delete tabelas[chave];
  for (const chave of Object.keys(inseridos)) delete inseridos[chave];
  chamadas.length = 0;
  contadorCampanhas = 0;
  contextoListaLimpaFalso.atual = {
    telefonesRecentes90Dias: new Set<string>(),
    empresasRecentes90Dias: new Set<string>(),
    naoAceitouContato: new Set<string>(),
    empresasNaoAceitouContato: new Set<string>(),
  };
}

function campanhaLinha(indice: number, extra: Linha = {}): Linha {
  return {
    id: `c${indice}`,
    conta_id: 'conta-1',
    nome: `Campanha ${indice}`,
    lista_id: `l${indice}`,
    modelo_id: `m${indice}`,
    quantidade: 10,
    dias: 2,
    empresas_por_dia: 5,
    baloes: [1],
    status: 'ativa',
    aviso_pausa: null,
    criado_em: '2026-12-14T12:00:00.000Z',
    ...extra,
  };
}

function envioLinha(
  id: string,
  campanhaId: string,
  status: string,
  agendadoPara = '2026-12-14T15:00:00.000Z',
  contaId = 'conta-1',
): Linha {
  return {
    id,
    conta_id: contaId,
    campanha_id: campanhaId,
    status,
    agendado_para: agendadoPara,
  };
}

function respostaLinha(indice: number, envioId: string | null, contaId = 'conta-1'): Linha {
  return {
    id: `r-${String(indice).padStart(5, '0')}`,
    conta_id: contaId,
    envio_id: envioId,
  };
}

function aquecimentoLinha(extra: Linha = {}): Linha {
  return {
    conta_id: 'conta-1',
    resposta_conexao: 'novo',
    origem: 'novo',
    inicio: '2026-11-01',
    degrau: 120,
    degrau_desde: '2026-11-15',
    parado: false,
    limite_diario: 120,
    avaliado_em: null,
    desceu_em: null,
    ...extra,
  };
}

describe('listarCampanhasDaConta', () => {
  beforeEach(() => {
    limparEstado();
    tabelas.campanhas = [
      campanhaLinha(1, { criado_em: '2026-12-15T12:00:00.000Z', baloes: null }),
      campanhaLinha(2, {
        criado_em: '2026-12-14T12:00:00.000Z',
        status: 'pausada',
        aviso_pausa: 'Qualidade amarela',
      }),
      campanhaLinha(3, { conta_id: 'conta-2', criado_em: '2026-12-16T12:00:00.000Z' }),
    ];
    tabelas.modelos = [
      {
        id: 'm1',
        conta_id: 'conta-1',
        nome: 'Tabela de dezembro',
        categoria: 'marketing',
        categoria_aprovada: null,
        status: 'aprovado',
        simulado: false,
        balao_2: null,
        balao_3: null,
        criado_em: '2026-12-01T12:00:00.000Z',
      },
      {
        id: 'm2',
        conta_id: 'conta-1',
        nome: 'Aviso de entrega',
        categoria: 'utilidade',
        categoria_aprovada: 'utilidade',
        status: 'aprovado',
        simulado: false,
        balao_2: null,
        balao_3: null,
        criado_em: '2026-11-01T12:00:00.000Z',
      },
    ];
    tabelas.listas = [
      { id: 'l1', conta_id: 'conta-1', nome: 'Padarias SP' },
      { id: 'l2', conta_id: 'conta-1', nome: 'Mercados RJ' },
    ];

    const enviosC1: Linha[] = Array.from({ length: 1000 }, (_, indice) =>
      envioLinha(`e-${String(indice).padStart(4, '0')}`, 'c1', 'enviada'),
    );
    const extras: Array<[string, string, Partial<Linha>]> = [
      ['e-1000', 'entregue', { agendado_para: '2026-12-16T02:00:00.000Z' }],
      ['e-1001', 'lida', {}],
      ['e-1002', 'respondida', {}],
      ['e-1003', 'falhou', {}],
      ['e-1004', 'na_fila', {}],
      ['e-1005', 'incerto', {}],
      ['e-1006', 'enviando', {}],
      ['e-1007', 'cancelada', {}],
    ];
    for (const [id, status, extra] of extras) {
      enviosC1.push({
        ...envioLinha(id, 'c1', status),
        ...(extra as Linha),
      });
    }
    tabelas.envios = [
      ...enviosC1,
      envioLinha('e-c2', 'c2', 'entregue'),
      envioLinha('e-outra', 'c3', 'enviada', '2026-12-14T15:00:00.000Z', 'conta-2'),
    ];

    const respostas: Linha[] = [];
    let indiceResposta = 0;
    for (let indice = 1; indice <= 1000; indice += 1) {
      respostas.push(respostaLinha(indiceResposta, `e-${String(indice).padStart(4, '0')}`));
      indiceResposta += 1;
    }
    respostas.push(
      respostaLinha(indiceResposta++, 'e-0001'), // repetida
      respostaLinha(indiceResposta++, 'e-1002'), // já respondida pelo status
      respostaLinha(indiceResposta++, 'e-1003'), // entregue com resposta
      respostaLinha(indiceResposta++, null),
      respostaLinha(indiceResposta++, 'e-c2'),
      respostaLinha(indiceResposta, 'e-inexistente'),
    );
    tabelas.respostas = respostas;
  });

  it('pagina além de 1.000 linhas, filtra por conta e agrega todos os campos', async () => {
    const campanhas = await listarCampanhasDaConta('conta-1');

    expect(campanhas.map((campanha) => campanha.id)).toEqual(['c1', 'c2']);
    expect(campanhas).toHaveLength(2);

    const [c1, c2] = campanhas;
    expect(c1).toMatchObject({
      id: 'c1',
      nome: 'Campanha 1',
      listaId: 'l1',
      modeloId: 'm1',
      nomeModelo: 'Tabela de dezembro',
      mensagem: 'Tabela de dezembro',
      lista: 'Padarias SP',
      categoria: 'marketing',
      quantidade: 10,
      dias: 2,
      empresasPorDia: 5,
      baloes: [1],
      status: 'ativa',
      avisoPausa: null,
      criadoEm: '2026-12-15T12:00:00.000Z',
      enviosPorStatus: {
        enviada: 1000,
        entregue: 1,
        lida: 1,
        respondida: 1,
        falhou: 1,
        na_fila: 1,
        incerto: 1,
        enviando: 1,
        cancelada: 1,
      },
      enviadas: 1003,
      entregues: 3,
      lidas: 2,
      respostas: 1002,
      falhas: 1,
      naFila: 1,
      incertos: 1,
      primeiroDia: '2026-12-14',
      ultimoDia: '2026-12-15',
    });

    expect(c2).toMatchObject({
      id: 'c2',
      nomeModelo: 'Aviso de entrega',
      lista: 'Mercados RJ',
      categoria: 'utilidade',
      status: 'pausada',
      avisoPausa: 'Qualidade amarela',
      enviosPorStatus: { entregue: 1 },
      enviadas: 1,
      entregues: 1,
      lidas: 0,
      respostas: 1,
      falhas: 0,
      naFila: 0,
      incertos: 0,
      primeiroDia: '2026-12-14',
      ultimoDia: '2026-12-14',
    });

    const leituras = chamadas.filter(
      (chamada) =>
        !chamada.inserindo &&
        ['campanhas', 'envios', 'respostas', 'modelos', 'listas'].includes(chamada.tabela),
    );
    expect(leituras.length).toBeGreaterThanOrEqual(5);
    for (const leitura of leituras) {
      expect(leitura.filtrosEq).toContainEqual(['conta_id', 'conta-1']);
    }

    const rangesDeEnvios = chamadas
      .filter((chamada) => chamada.tabela === 'envios' && chamada.range !== undefined)
      .map((chamada) => chamada.range);
    expect(rangesDeEnvios).toContainEqual([0, 999]);
    expect(rangesDeEnvios).toContainEqual([1000, 1999]);

    const rangesDeRespostas = chamadas
      .filter((chamada) => chamada.tabela === 'respostas' && chamada.range !== undefined)
      .map((chamada) => chamada.range);
    expect(rangesDeRespostas).toContainEqual([0, 999]);
    expect(rangesDeRespostas).toContainEqual([1000, 1999]);
  });

  it('campanha sem envios aparece zerada e com modelo/lista removidos', async () => {
    tabelas.campanhas = [
      campanhaLinha(9, {
        modelo_id: 'sumiu',
        lista_id: 'sumiu',
        baloes: [1, 2],
        quantidade: 0,
      }),
    ];
    tabelas.envios = [];
    tabelas.respostas = [];
    tabelas.modelos = [];
    tabelas.listas = [];

    const [campanha] = await listarCampanhasDaConta('conta-1');

    expect(campanha).toMatchObject({
      nomeModelo: '(modelo removido)',
      mensagem: '(modelo removido)',
      lista: '(lista removida)',
      categoria: 'marketing',
      baloes: [1, 2],
      status: 'ativa',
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

describe('lerLimitePorDiaDaConta', () => {
  beforeEach(() => {
    limparEstado();
  });

  it('sem trajetória devolve 0: nenhuma Campanha é confirmada', async () => {
    await expect(lerLimitePorDiaDaConta('conta-1', AGORA)).resolves.toBe(0);
  });

  it('com trajetória em degraus devolve o degrau do dia', async () => {
    tabelas.aquecimento_numero = [aquecimentoLinha({ degrau: 120 })];
    await expect(lerLimitePorDiaDaConta('conta-1', AGORA)).resolves.toBe(120);
  });

  it('nas etapas iniciais ou parado devolve 0', async () => {
    tabelas.aquecimento_numero = [
      aquecimentoLinha({ inicio: '2026-12-14', degrau_desde: '2026-12-24' }),
    ];
    await expect(lerLimitePorDiaDaConta('conta-1', AGORA)).resolves.toBe(0);

    tabelas.aquecimento_numero = [aquecimentoLinha({ parado: true })];
    await expect(lerLimitePorDiaDaConta('conta-1', AGORA)).resolves.toBe(0);
  });

  it('nunca passa do limite da Meta, mesmo com degrau acima de 250', async () => {
    tabelas.aquecimento_numero = [aquecimentoLinha({ degrau: 999 })];
    await expect(lerLimitePorDiaDaConta('conta-1', AGORA)).resolves.toBe(250);
  });
});

describe('criarCampanha: início agendado', () => {
  const ENTRADA = {
    nome: 'Padarias',
    listaId: 'l1',
    modeloId: 'm1',
    baloes: [1],
    quantidade: 2,
    dias: 1,
    empresasPorDia: 2,
  };

  beforeEach(() => {
    limparEstado();
    vi.stubEnv('KAPSO_MODO', 'sandbox');
    obterCanalEModo.mockClear();
    obterCanalEModo.mockReturnValue({ canal: null, modo: 'sandbox' });
    tabelas.modelos = [
      {
        id: 'm1',
        conta_id: 'conta-1',
        nome: 'Tabela de dezembro',
        categoria: 'marketing',
        categoria_aprovada: 'marketing',
        status: 'aprovado',
        simulado: false,
        balao_2: null,
        balao_3: null,
      },
    ];
    tabelas.aquecimento_numero = [aquecimentoLinha({ degrau: 30 })];
    tabelas.lista_empresas = [
      { conta_id: 'conta-1', lista_id: 'l1', empresa_id: 'emp-1' },
      { conta_id: 'conta-1', lista_id: 'l1', empresa_id: 'emp-2' },
    ];
    tabelas.empresas = [
      {
        id: 'emp-1',
        conta_id: 'conta-1',
        cnpj: '11111111000111',
        razao_social: 'Padaria Um',
        celular: '11999999991',
        situacao_codigo: '02',
        situacao: 'ATIVA',
        eh_mei: false,
      },
      {
        id: 'emp-2',
        conta_id: 'conta-1',
        cnpj: '22222222000122',
        razao_social: 'Padaria Dois',
        celular: '11999999992',
        situacao_codigo: '02',
        situacao: 'ATIVA',
        eh_mei: false,
      },
    ];
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('inicioEm feriado (25/12) começa na segunda útil seguinte às 9h de Brasília', async () => {
    const criada = await criarCampanha('conta-1', { ...ENTRADA, inicioEm: '2026-12-25' }, AGORA);

    expect(criada).toEqual({
      id: 'campanha-1',
      nome: 'Padarias',
      quantidade: 2,
      categoria: 'marketing',
      baloes: [1],
    });
    expect(inseridos.campanhas?.[0]).toMatchObject({
      conta_id: 'conta-1',
      nome: 'Padarias',
      lista_id: 'l1',
      modelo_id: 'm1',
      quantidade: 2,
      dias: 1,
      empresas_por_dia: 2,
      baloes: [1],
      status: 'ativa',
    });
    const envios = inseridos.envios ?? [];
    expect(envios).toHaveLength(2);
    expect(envios.map((envio) => envio.agendado_para)).toEqual([
      '2026-12-28T12:00:00.000Z',
      '2026-12-28T16:00:00.000Z',
    ]);
    expect(envios[0]).toMatchObject({
      conta_id: 'conta-1',
      campanha_id: 'campanha-1',
      empresa_id: 'emp-1',
      telefone_e164: '+5511999999991',
      razao_social: 'Padaria Um',
      status: 'na_fila',
      chave_idempotencia: 'campanha-1:emp-1',
    });
    expect(envios[1]).toMatchObject({
      conta_id: 'conta-1',
      campanha_id: 'campanha-1',
      empresa_id: 'emp-2',
      razao_social: 'Padaria Dois',
      status: 'na_fila',
      chave_idempotencia: 'campanha-1:emp-2',
    });
    expect(obterCanalEModo).toHaveBeenCalled();
  });

  it('inicioEm futuro começa às 9h de Brasília do dia escolhido', async () => {
    await criarCampanha('conta-1', { ...ENTRADA, quantidade: 1, inicioEm: '2026-12-16' }, AGORA);

    expect((inseridos.envios ?? []).map((envio) => envio.agendado_para)).toEqual([
      '2026-12-16T12:00:00.000Z',
    ]);
  });

  it('sem inicioEm usa o instante da criação como início do Ritmo', async () => {
    // 15:00Z = 12h de Brasília na segunda: começando dentro da janela, a
    // única empresa sai hoje mesmo, às 12h de Brasília.
    await criarCampanha('conta-1', { ...ENTRADA, quantidade: 1 }, AGORA);

    expect((inseridos.envios ?? []).map((envio) => envio.agendado_para)).toEqual([
      '2026-12-14T15:00:00.000Z',
    ]);
  });

  it('exclui pela Empresa (id) mesmo com celular novo, nos 90 dias e em "não aceitou contato"', async () => {
    contextoListaLimpaFalso.atual = {
      telefonesRecentes90Dias: new Set(),
      empresasRecentes90Dias: new Set(['emp-1']),
      naoAceitouContato: new Set(),
      empresasNaoAceitouContato: new Set(),
    };
    const porEnvioRecente = await criarCampanha('conta-1', ENTRADA, AGORA);
    expect(porEnvioRecente.quantidade).toBe(1);
    expect((inseridos.envios ?? []).map((envio) => envio.empresa_id)).toEqual(['emp-2']);

    contextoListaLimpaFalso.atual = {
      telefonesRecentes90Dias: new Set(),
      empresasRecentes90Dias: new Set(),
      naoAceitouContato: new Set(),
      empresasNaoAceitouContato: new Set(['emp-2']),
    };
    const porNaoAceitou = await criarCampanha('conta-1', ENTRADA, AGORA);
    expect(porNaoAceitou.quantidade).toBe(1);
    expect(
      (inseridos.envios ?? []).filter((envio) => envio.campanha_id === porNaoAceitou.id),
    ).toEqual([expect.objectContaining({ empresa_id: 'emp-1' })]);
  });
});
