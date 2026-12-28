import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Chamada {
  tabela: string;
  contagem: boolean;
  filtrosEq: Array<[string, unknown]>;
  filtrosIn: Record<string, readonly unknown[]>;
  gtes: Array<[string, unknown]>;
  lts: Array<[string, unknown]>;
}

const chamadas: Chamada[] = [];
let enviosHojeNoBanco = 0;

function clienteFalso() {
  return {
    from(tabela: string) {
      const chamada: Chamada = {
        tabela,
        contagem: false,
        filtrosEq: [],
        filtrosIn: {},
        gtes: [],
        lts: [],
      };
      chamadas.push(chamada);
      const consulta = {
        select(_colunas?: string, opcoes?: { count?: string; head?: boolean }) {
          if (opcoes?.head === true) chamada.contagem = true;
          return consulta;
        },
        eq(coluna: string, valor: unknown) {
          chamada.filtrosEq.push([coluna, valor]);
          return consulta;
        },
        in(coluna: string, valores: readonly unknown[]) {
          chamada.filtrosIn[coluna] = valores;
          return consulta;
        },
        gte(coluna: string, valor: unknown) {
          chamada.gtes.push([coluna, valor]);
          return consulta;
        },
        lt(coluna: string, valor: unknown) {
          chamada.lts.push([coluna, valor]);
          return consulta;
        },
        order() {
          return consulta;
        },
        maybeSingle: async () => ({ data: null, error: null }),
        then<TResult1 = { data: unknown; error: null; count?: number }>(
          aoResolver?:
            | ((valor: {
                data: unknown;
                error: null;
                count?: number;
              }) => TResult1 | PromiseLike<TResult1>)
            | null,
          aoRejeitar?: ((motivo: unknown) => unknown) | null,
        ) {
          const resultado =
            chamada.contagem && tabela === 'envios'
              ? { data: null, error: null, count: enviosHojeNoBanco }
              : { data: [], error: null };
          return Promise.resolve(resultado).then(aoResolver, aoRejeitar);
        },
      };
      return consulta;
    },
  };
}

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({ createAdminClient: clienteFalso }));
vi.mock('@/lib/campanhas/servidor', () => ({ lerUsoKapsoMes: vi.fn() }));
vi.mock('@/lib/modelos/canal-servidor', () => ({
  obterCanalEModo: () => ({ canal: null, modo: 'sandbox' as const }),
}));
vi.mock('../aquecimento/servidor', () => ({
  avaliarAquecimentoNoBanco: vi.fn(),
  hojeEmBrasilia: vi.fn(() => '2026-12-27'),
  iniciarAquecimento: vi.fn(),
  lerDiasSeguidosDeEnvio: vi.fn(async () => null),
  lerEstadoAquecimento: vi.fn(async () => null),
}));
vi.mock('../protecoes/servidor', () => ({
  aplicarProtecoesQualidadeNoBanco: vi.fn(),
  contarTelefones24h: vi.fn(async () => 7),
}));

const { carregarNumero } = await import('./servidor');

describe('carregarNumero: enviadosHoje', () => {
  beforeEach(() => {
    chamadas.length = 0;
    enviosHojeNoBanco = 0;
  });

  function consultaDeHoje() {
    return chamadas.find((chamada) => chamada.tabela === 'envios' && chamada.contagem);
  }

  it('conta os envios de hoje da conta e usa a janela do dia de Brasília', async () => {
    enviosHojeNoBanco = 5;
    const dados = await carregarNumero('conta-1', new Date('2026-12-28T02:59:59Z'));
    expect(dados.enviadosHoje).toBe(5);
    expect(dados.enviados24h).toBe(7);

    const consulta = consultaDeHoje();
    expect(consulta?.filtrosEq).toContainEqual(['conta_id', 'conta-1']);
    expect(consulta?.filtrosIn.status).toEqual(['enviada', 'entregue', 'lida', 'respondida']);
    // 23h59 de 27/12 em Brasília ainda é o dia 27.
    expect(consulta?.gtes).toContainEqual(['enviado_em', '2026-12-27T00:00:00-03:00']);
    expect(consulta?.lts).toContainEqual(['enviado_em', '2026-12-28T00:00:00-03:00']);
  });

  it('passada a meia-noite de Brasília (03h UTC), a janela vira para o dia seguinte', async () => {
    enviosHojeNoBanco = 2;
    const dados = await carregarNumero('conta-1', new Date('2026-12-28T03:00:00Z'));
    expect(dados.enviadosHoje).toBe(2);

    const consulta = consultaDeHoje();
    expect(consulta?.gtes).toContainEqual(['enviado_em', '2026-12-28T00:00:00-03:00']);
    expect(consulta?.lts).toContainEqual(['enviado_em', '2026-12-29T00:00:00-03:00']);
  });
});
