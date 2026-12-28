import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Filtro {
  nome: string;
  argumentos: unknown[];
}

interface Chamada {
  tabela: string;
  operacao: 'select' | 'update';
  filtros: Filtro[];
  ordens: [string, unknown][];
  limite: number | null;
  atualizacao: Record<string, unknown> | null;
}

interface Resultado {
  data: unknown;
  error: { message: string } | null;
}

const chamadas: Chamada[] = [];
const respostasPorTabela: Record<string, Resultado[]> = {};
let criarClienteChamadas = 0;
const telefonesBloqueados = vi.fn();

const ok = (data: unknown): Resultado => ({ data, error: null });

function criarClienteFalso() {
  criarClienteChamadas += 1;
  return {
    from(tabela: string) {
      const chamada: Chamada = {
        tabela,
        operacao: 'select',
        filtros: [],
        ordens: [],
        limite: null,
        atualizacao: null,
      };
      chamadas.push(chamada);
      const consulta: Record<string, unknown> = {};
      consulta.select = () => consulta;
      consulta.update = (valores: Record<string, unknown>) => {
        chamada.operacao = 'update';
        chamada.atualizacao = valores;
        return consulta;
      };
      for (const filtro of ['eq', 'in', 'is']) {
        consulta[filtro] = (...argumentos: unknown[]) => {
          chamada.filtros.push({ nome: filtro, argumentos });
          return consulta;
        };
      }
      consulta.order = (coluna: string, opcoes?: unknown) => {
        chamada.ordens.push([coluna, opcoes]);
        return consulta;
      };
      consulta.limit = (limite: number) => {
        chamada.limite = limite;
        return consulta;
      };
      consulta.then = (
        resolver: (valor: Resultado) => unknown,
        rejeitar: (erro: unknown) => unknown,
      ) => {
        const fila = respostasPorTabela[tabela] ?? [ok([])];
        const proxima = fila.length > 1 ? fila.shift()! : fila[0]!;
        return Promise.resolve(proxima).then(resolver, rejeitar);
      };
      return consulta;
    },
  };
}

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({ createAdminClient: criarClienteFalso }));
vi.mock('../listas/impedimentos', () => ({
  telefonesEmNaoAceitouContato: telefonesBloqueados,
}));

const { listarRespostasDaConta, marcarRespostasLidas } = await import('./servidor');

beforeEach(() => {
  chamadas.length = 0;
  criarClienteChamadas = 0;
  telefonesBloqueados.mockReset();
  telefonesBloqueados.mockResolvedValue(new Set());
  for (const chave of Object.keys(respostasPorTabela)) delete respostasPorTabela[chave];
});

describe('listarRespostasDaConta', () => {
  it('traz Campanha, Modelo, Envio, lida e bloqueio, sempre filtrando a Conta', async () => {
    respostasPorTabela.respostas = [
      ok([
        {
          id: 'r1',
          envio_id: 'e1',
          campanha_id: null,
          telefone_e164: '+5511999999999',
          razao_social: 'Empresa A',
          texto: 'oi',
          tipo_mensagem: 'text',
          classificacao: null,
          custo_ia_usd: null,
          recebida_em: '2026-12-27T12:00:00.000Z',
          lida_em: null,
        },
        {
          id: 'r2',
          envio_id: 'e2',
          campanha_id: null,
          telefone_e164: '+5511888888888',
          razao_social: 'Empresa B',
          texto: 'pare',
          tipo_mensagem: 'text',
          classificacao: 'parar',
          custo_ia_usd: '0.0012',
          recebida_em: '2026-12-27T13:00:00.000Z',
          lida_em: '2026-12-27T13:05:00.000Z',
        },
        {
          id: 'r3',
          envio_id: null,
          campanha_id: 'c2',
          telefone_e164: '+5511777777777',
          razao_social: 'Empresa C',
          texto: 'outra',
          tipo_mensagem: 'text',
          classificacao: 'outro',
          custo_ia_usd: 0.5,
          recebida_em: '2026-12-27T11:00:00.000Z',
          lida_em: null,
        },
      ]),
    ];
    respostasPorTabela.envios = [
      ok([
        { id: 'e1', campanha_id: 'c1', enviado_em: '2026-12-27T10:00:00.000Z' },
        { id: 'e2', campanha_id: 'c-envio', enviado_em: null },
      ]),
    ];
    respostasPorTabela.campanhas = [
      ok([
        { id: 'c1', nome: 'Campanha 1', modelo_id: 'm1' },
        { id: 'c-envio', nome: 'Campanha do Envio', modelo_id: 'm1' },
        { id: 'c2', nome: 'Campanha 2', modelo_id: 'm2' },
      ]),
    ];
    respostasPorTabela.modelos = [
      ok([
        { id: 'm1', nome: 'Modelo 1', legenda: 'Legenda 1' },
        { id: 'm2', nome: 'Modelo 2', legenda: 'Legenda 2' },
      ]),
    ];
    telefonesBloqueados.mockResolvedValue(new Set(['+5511888888888']));

    const respostas = await listarRespostasDaConta('c1');

    expect(respostas).toEqual([
      {
        id: 'r1',
        telefoneE164: '+5511999999999',
        razaoSocial: 'Empresa A',
        texto: 'oi',
        tipoMensagem: 'text',
        nomeCampanha: 'Campanha 1',
        classificacao: null,
        custoIaUsd: null,
        recebidaEm: '2026-12-27T12:00:00.000Z',
        lidaEm: null,
        campanha: 'Campanha 1',
        mensagem: 'Modelo 1',
        mensagemEnviada: 'Legenda 1',
        enviadaEm: '2026-12-27T10:00:00.000Z',
        bloqueada: false,
      },
      {
        id: 'r2',
        telefoneE164: '+5511888888888',
        razaoSocial: 'Empresa B',
        texto: 'pare',
        tipoMensagem: 'text',
        nomeCampanha: 'Campanha do Envio',
        classificacao: 'parar',
        custoIaUsd: 0.0012,
        recebidaEm: '2026-12-27T13:00:00.000Z',
        lidaEm: '2026-12-27T13:05:00.000Z',
        campanha: 'Campanha do Envio',
        mensagem: 'Modelo 1',
        mensagemEnviada: 'Legenda 1',
        enviadaEm: null,
        bloqueada: true,
      },
      {
        id: 'r3',
        telefoneE164: '+5511777777777',
        razaoSocial: 'Empresa C',
        texto: 'outra',
        tipoMensagem: 'text',
        nomeCampanha: 'Campanha 2',
        classificacao: 'outro',
        custoIaUsd: 0.5,
        recebidaEm: '2026-12-27T11:00:00.000Z',
        lidaEm: null,
        campanha: 'Campanha 2',
        mensagem: 'Modelo 2',
        mensagemEnviada: 'Legenda 2',
        enviadaEm: null,
        bloqueada: false,
      },
    ]);

    expect(telefonesBloqueados).toHaveBeenCalledWith(expect.anything(), 'c1', [
      '+5511999999999',
      '+5511888888888',
      '+5511777777777',
    ]);
    expect(chamadas.map((chamada) => chamada.tabela)).toEqual([
      'respostas',
      'envios',
      'campanhas',
      'modelos',
    ]);
    for (const chamada of chamadas) {
      expect(chamada.filtros).toContainEqual({ nome: 'eq', argumentos: ['conta_id', 'c1'] });
    }
    expect(chamadas[0]!.filtros).toContainEqual({
      nome: 'eq',
      argumentos: ['conta_id', 'c1'],
    });
    expect(chamadas[0]!.ordens).toEqual([['recebida_em', { ascending: false }]]);
    expect(chamadas[0]!.limite).toBe(100);
  });

  it('sem respostas devolve lista vazia sem consultar envios nem bloqueios', async () => {
    respostasPorTabela.respostas = [ok([])];
    const respostas = await listarRespostasDaConta('c1');
    expect(respostas).toEqual([]);
    expect(telefonesBloqueados).not.toHaveBeenCalled();
    expect(chamadas.map((chamada) => chamada.tabela)).toEqual(['respostas']);
  });

  it('propaga a mensagem de erro do banco', async () => {
    respostasPorTabela.respostas = [{ data: null, error: { message: 'respostas fora do ar' } }];
    await expect(listarRespostasDaConta('c1')).rejects.toThrow(/respostas fora do ar/);
  });
});

describe('marcarRespostasLidas', () => {
  it('marca só respostas da Conta da sessão ainda não lidas e devolve quantas mudaram', async () => {
    respostasPorTabela.respostas = [ok([{ id: 'r1' }, { id: 'r2' }])];

    const lidas = await marcarRespostasLidas('c1', ['r1', 'r2', 'r1']);

    expect(lidas).toBe(2);
    const chamada = chamadas[0]!;
    expect(chamada.tabela).toBe('respostas');
    expect(chamada.operacao).toBe('update');
    expect(chamada.atualizacao).toEqual({ lida_em: expect.any(String) });
    expect(Number.isNaN(Date.parse(String(chamada.atualizacao?.lida_em)))).toBe(false);
    expect(chamada.filtros).toEqual([
      { nome: 'eq', argumentos: ['conta_id', 'c1'] },
      { nome: 'in', argumentos: ['id', ['r1', 'r2']] },
      { nome: 'is', argumentos: ['lida_em', null] },
    ]);
  });

  it('sem ids não chama o banco', async () => {
    const lidas = await marcarRespostasLidas('c1', []);
    expect(lidas).toBe(0);
    expect(criarClienteChamadas).toBe(0);
  });

  it('falha do banco lança a mensagem', async () => {
    respostasPorTabela.respostas = [{ data: null, error: { message: 'update negado' } }];
    await expect(marcarRespostasLidas('c1', ['r1'])).rejects.toThrow(/update negado/);
  });
});
