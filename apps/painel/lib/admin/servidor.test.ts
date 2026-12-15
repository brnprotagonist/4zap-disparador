import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Resposta {
  data: unknown;
  error: { message: string } | null;
}

interface Chamada {
  tabela: string;
  operacao: string;
  argumentos: unknown[];
  filtros: [string, unknown[]][];
}

const chamadas: Chamada[] = [];
let respostas: Record<string, Resposta[]> = {};

// Cliente administrativo falso: cada consulta vira uma `Chamada` e resolve com
// a próxima resposta da fila da tabela (a última se repete).
function clienteFalso() {
  return {
    from(tabela: string) {
      const chamada: Chamada = { tabela, operacao: 'select', argumentos: [], filtros: [] };
      chamadas.push(chamada);
      const consulta: Record<string, unknown> = {};
      for (const metodo of ['select', 'insert', 'delete', 'update', 'upsert']) {
        consulta[metodo] = (...argumentos: unknown[]) => {
          if (metodo !== 'select' || chamada.operacao === 'select') {
            chamada.operacao = metodo;
            chamada.argumentos = argumentos;
          }
          return consulta;
        };
      }
      for (const filtro of ['eq', 'neq', 'in', 'gte', 'or', 'not', 'order', 'range', 'is']) {
        consulta[filtro] = (...argumentos: unknown[]) => {
          chamada.filtros.push([filtro, argumentos]);
          return consulta;
        };
      }
      consulta.maybeSingle = () => consulta;
      consulta.then = (
        resolver: (r: Resposta | undefined) => unknown,
        rejeitar: (e: unknown) => unknown,
      ) => {
        const fila = respostas[tabela] ?? [{ data: [], error: null }];
        const proxima = fila.length > 1 ? fila.shift() : fila[0];
        return Promise.resolve(proxima).then(resolver, rejeitar);
      };
      return consulta;
    },
  };
}

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({ createAdminClient: clienteFalso }));

const { definirBloqueio, definirRecurso, ehAdminPlataforma, listarContas } =
  await import('./servidor');

const ok = (data: unknown): Resposta => ({ data, error: null });
const falha = (message: string): Resposta => ({ data: null, error: { message } });

beforeEach(() => {
  chamadas.length = 0;
  respostas = {};
});

describe('ehAdminPlataforma', () => {
  it('true quando o usuário está em admins_plataforma', async () => {
    respostas.admins_plataforma = [ok({ user_id: 'u1' })];
    expect(await ehAdminPlataforma('u1')).toBe(true);
    expect(chamadas[0]?.filtros).toContainEqual(['eq', ['user_id', 'u1']]);
  });

  it('false quando a leitura deu certo e não há linha', async () => {
    respostas.admins_plataforma = [ok(null)];
    expect(await ehAdminPlataforma('u1')).toBe(false);
  });

  it('falha de leitura lança em vez de negar ou conceder', async () => {
    respostas.admins_plataforma = [falha('sem conexão')];
    await expect(ehAdminPlataforma('u1')).rejects.toThrow(/sem conexão/);
  });
});

describe('definirBloqueio', () => {
  beforeEach(() => {
    respostas.contas = [ok([{ id: 'c1' }])];
  });

  it('bloquear grava bloqueada e bloqueada_em com a hora de agora', async () => {
    const antes = Date.now();
    await definirBloqueio('c1', true);
    const [chamada] = chamadas;
    expect(chamada?.tabela).toBe('contas');
    expect(chamada?.operacao).toBe('update');
    const valores = chamada?.argumentos[0] as { bloqueada: boolean; bloqueada_em: string };
    expect(valores.bloqueada).toBe(true);
    expect(Date.parse(valores.bloqueada_em)).toBeGreaterThanOrEqual(antes);
    expect(chamada?.filtros).toContainEqual(['eq', ['id', 'c1']]);
  });

  it('desbloquear limpa bloqueada_em', async () => {
    await definirBloqueio('c1', false);
    expect(chamadas[0]?.argumentos[0]).toEqual({ bloqueada: false, bloqueada_em: null });
  });

  it('falha do Supabase lança', async () => {
    respostas.contas = [falha('permissão negada')];
    await expect(definirBloqueio('c1', true)).rejects.toThrow(/permissão negada/);
  });

  it('Conta inexistente lança em vez de fingir que bloqueou', async () => {
    respostas.contas = [ok([])];
    await expect(definirBloqueio('c1', true)).rejects.toThrow(/não encontrada/);
  });
});

describe('definirRecurso', () => {
  it('conceder faz upsert ignorando duplicata', async () => {
    await definirRecurso('c1', 'busca_cnpj', true);
    const [chamada] = chamadas;
    expect(chamada?.tabela).toBe('conta_recursos');
    expect(chamada?.operacao).toBe('upsert');
    expect(chamada?.argumentos).toEqual([
      { conta_id: 'c1', recurso: 'busca_cnpj' },
      { onConflict: 'conta_id,recurso', ignoreDuplicates: true },
    ]);
  });

  it('tirar apaga a linha da Conta e do recurso', async () => {
    await definirRecurso('c1', 'busca_cnpj', false);
    const [chamada] = chamadas;
    expect(chamada?.operacao).toBe('delete');
    expect(chamada?.filtros).toContainEqual(['eq', ['conta_id', 'c1']]);
    expect(chamada?.filtros).toContainEqual(['eq', ['recurso', 'busca_cnpj']]);
  });

  it('falha do Supabase lança ao conceder e ao tirar', async () => {
    respostas.conta_recursos = [falha('violação')];
    await expect(definirRecurso('c1', 'busca_cnpj', true)).rejects.toThrow(/violação/);
    await expect(definirRecurso('c1', 'busca_cnpj', false)).rejects.toThrow(/violação/);
  });
});

describe('listarContas', () => {
  it('agrega usuários, recursos, campanhas ativas e envios das 24h por Conta', async () => {
    respostas.contas = [
      ok([
        {
          id: 'c1',
          nome: 'A',
          criado_em: '2026-12-01T00:00:00Z',
          bloqueada: false,
          bloqueada_em: null,
        },
        {
          id: 'c2',
          nome: 'B',
          criado_em: '2026-12-02T00:00:00Z',
          bloqueada: true,
          bloqueada_em: '2026-12-10T00:00:00Z',
        },
      ]),
    ];
    respostas.conta_usuarios = [ok([{ conta_id: 'c1' }, { conta_id: 'c1' }, { conta_id: 'c2' }])];
    respostas.conta_recursos = [ok([{ conta_id: 'c2', recurso: 'busca_cnpj' }])];
    respostas.campanhas = [ok([{ conta_id: 'c1' }, { conta_id: 'c1' }])];
    respostas.envios = [ok([{ conta_id: 'c2' }, { conta_id: 'c2' }, { conta_id: 'c2' }])];

    const contas = await listarContas(new Date('2026-12-14T13:00:00Z'));

    expect(contas).toEqual([
      {
        id: 'c1',
        nome: 'A',
        criadoEm: '2026-12-01T00:00:00Z',
        bloqueada: false,
        bloqueadaEm: null,
        usuarios: 2,
        recursos: [],
        campanhasAtivas: 2,
        enviosUltimas24h: 0,
      },
      {
        id: 'c2',
        nome: 'B',
        criadoEm: '2026-12-02T00:00:00Z',
        bloqueada: true,
        bloqueadaEm: '2026-12-10T00:00:00Z',
        usuarios: 1,
        recursos: ['busca_cnpj'],
        campanhasAtivas: 0,
        enviosUltimas24h: 3,
      },
    ]);
    const envios = chamadas.find((c) => c.tabela === 'envios');
    expect(envios?.filtros).toContainEqual(['not', ['status', 'in', '(na_fila,cancelada)']]);
    const campanhas = chamadas.find((c) => c.tabela === 'campanhas');
    expect(campanhas?.filtros).toContainEqual(['eq', ['status', 'ativa']]);
  });

  it('lê todas as páginas quando o Supabase corta em 1000 linhas', async () => {
    respostas.contas = [
      ok([{ id: 'c1', nome: 'A', criado_em: 'x', bloqueada: false, bloqueada_em: null }]),
    ];
    const pagina = Array.from({ length: 1000 }, () => ({ conta_id: 'c1' }));
    respostas.envios = [ok(pagina), ok([{ conta_id: 'c1' }, { conta_id: 'c1' }])];

    const [conta] = await listarContas(new Date('2026-12-14T13:00:00Z'));

    expect(conta?.enviosUltimas24h).toBe(1002);
  });

  it('falha em qualquer consulta lança', async () => {
    respostas.contas = [ok([])];
    respostas.conta_recursos = [falha('recursos fora do ar')];
    await expect(listarContas()).rejects.toThrow(/recursos fora do ar/);
  });
});
