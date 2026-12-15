import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Resposta {
  data: unknown;
  error: { message: string } | null;
}

const filtros: [string, string, unknown][] = [];
let resposta: Resposta = { data: null, error: null };

// Cliente administrativo falso: registra tabela e filtros e devolve `resposta`.
function clienteFalso() {
  return {
    from(tabela: string) {
      filtros.push(['from', tabela, null]);
      const consulta = {
        select: () => consulta,
        eq: (coluna: string, valor: unknown) => {
          filtros.push(['eq', coluna, valor]);
          return consulta;
        },
        maybeSingle: async () => resposta,
      };
      return consulta;
    },
  };
}

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({ createAdminClient: clienteFalso }));

const { contaEstaBloqueada, contaTemRecurso, contaTemRecursoOuNao, situacaoDaConta } =
  await import('./acesso');

beforeEach(() => {
  filtros.length = 0;
  resposta = { data: null, error: null };
});

describe('contaEstaBloqueada', () => {
  it('lê a Conta pelo id e devolve true quando bloqueada', async () => {
    resposta = { data: { bloqueada: true }, error: null };
    expect(await contaEstaBloqueada('conta-1')).toBe(true);
    expect(filtros).toContainEqual(['from', 'contas', null]);
    expect(filtros).toContainEqual(['eq', 'id', 'conta-1']);
  });

  it('devolve false quando a Conta existe e não está bloqueada', async () => {
    resposta = { data: { bloqueada: false }, error: null };
    expect(await contaEstaBloqueada('conta-1')).toBe(false);
  });

  it('falha de leitura lança em vez de liberar', async () => {
    resposta = { data: null, error: { message: 'conexão caiu' } };
    await expect(contaEstaBloqueada('conta-1')).rejects.toThrow(/conexão caiu/);
  });

  it('Conta inexistente lança em vez de liberar', async () => {
    await expect(contaEstaBloqueada('conta-1')).rejects.toThrow(/não encontrada/);
  });
});

describe('contaTemRecurso', () => {
  it('true quando existe a linha do recurso', async () => {
    resposta = { data: { recurso: 'busca_cnpj' }, error: null };
    expect(await contaTemRecurso('conta-1', 'busca_cnpj')).toBe(true);
    expect(filtros).toContainEqual(['from', 'conta_recursos', null]);
    expect(filtros).toContainEqual(['eq', 'conta_id', 'conta-1']);
    expect(filtros).toContainEqual(['eq', 'recurso', 'busca_cnpj']);
  });

  it('false só quando a leitura deu certo e não há linha', async () => {
    expect(await contaTemRecurso('conta-1', 'busca_cnpj')).toBe(false);
  });

  it('falha de leitura lança em vez de devolver false', async () => {
    resposta = { data: null, error: { message: 'timeout' } };
    await expect(contaTemRecurso('conta-1', 'busca_cnpj')).rejects.toThrow(/timeout/);
  });
});

describe('situacaoDaConta', () => {
  it('sem vínculo com Conta: sem_conta, sem consultar o banco', async () => {
    expect(await situacaoDaConta(null)).toEqual({ situacao: 'sem_conta' });
    expect(filtros).toEqual([]);
  });

  it('Conta livre: ok com o contaId', async () => {
    resposta = { data: { bloqueada: false }, error: null };
    expect(await situacaoDaConta('conta-1')).toEqual({ situacao: 'ok', contaId: 'conta-1' });
  });

  it('Conta bloqueada: bloqueada', async () => {
    resposta = { data: { bloqueada: true }, error: null };
    expect(await situacaoDaConta('conta-1')).toEqual({ situacao: 'bloqueada' });
  });

  it('falha ao ler o bloqueio: bloqueada (nunca libera)', async () => {
    resposta = { data: null, error: { message: 'timeout' } };
    expect(await situacaoDaConta('conta-1')).toEqual({ situacao: 'bloqueada' });
  });
});

describe('contaTemRecursoOuNao', () => {
  it('true quando o recurso existe', async () => {
    resposta = { data: { recurso: 'busca_cnpj' }, error: null };
    expect(await contaTemRecursoOuNao('conta-1', 'busca_cnpj')).toBe(true);
  });

  it('falha de leitura vira false (recurso ausente)', async () => {
    resposta = { data: null, error: { message: 'timeout' } };
    expect(await contaTemRecursoOuNao('conta-1', 'busca_cnpj')).toBe(false);
  });
});
