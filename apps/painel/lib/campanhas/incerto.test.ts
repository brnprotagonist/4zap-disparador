import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({ createAdminClient: vi.fn() }));

const { lerResultadoIncerto, resolverIncerto } = await import('./incerto');

interface Linha {
  id: string;
  conta_id: string;
  status: string;
  atualizado_em: string;
  enviado_em: string | null;
}

// Cliente falso: o SELECT lê a linha e o UPDATE só altera as linhas que casam
// com todos os filtros .eq(), como o banco faria. `aoLer` roda depois do
// SELECT, para simular uma mudança no meio.
function clienteFalso(linhas: Linha[], erro: string | null = null, aoLer?: (l: Linha[]) => void) {
  const chamadas: Array<{ valores: Record<string, unknown>; filtros: Record<string, unknown> }> =
    [];
  const casa = (filtros: Record<string, unknown>) =>
    linhas.filter((linha) =>
      Object.entries(filtros).every(([coluna, valor]) => linha[coluna as keyof Linha] === valor),
    );
  const cliente = {
    from(tabela: string) {
      expect(tabela).toBe('envios');
      return {
        select(colunas: string) {
          expect(colunas).toBe('atualizado_em');
          const filtros: Record<string, unknown> = {};
          const consulta = {
            eq(coluna: string, valor: unknown) {
              filtros[coluna] = valor;
              return consulta;
            },
            async maybeSingle() {
              if (erro !== null) return { data: null, error: { message: erro } };
              const achada = casa(filtros)[0];
              const data = achada ? { atualizado_em: achada.atualizado_em } : null;
              aoLer?.(linhas);
              return { data, error: null };
            },
          };
          return consulta;
        },
        update(valores: Record<string, unknown>) {
          const filtros: Record<string, unknown> = {};
          const consulta = {
            eq(coluna: string, valor: unknown) {
              filtros[coluna] = valor;
              return consulta;
            },
            async select() {
              chamadas.push({ valores, filtros });
              const alteradas = casa(filtros);
              for (const linha of alteradas) Object.assign(linha, valores);
              return { data: alteradas.map((linha) => ({ id: linha.id })), error: null };
            },
          };
          return consulta;
        },
      };
    },
  };
  return { cliente: cliente as never, chamadas };
}

const TENTATIVA = '2026-12-14T10:00:00.000Z';
const incerta = (extra: Partial<Linha> = {}): Linha => ({
  id: 'e1',
  conta_id: 'c1',
  status: 'incerto',
  atualizado_em: TENTATIVA,
  enviado_em: null,
  ...extra,
});

describe('resolverIncerto', () => {
  it('saiu: muda incerto para enviada e grava enviado_em com o atualizado_em lido', async () => {
    const linhas = [incerta()];
    const { cliente, chamadas } = clienteFalso(linhas);
    expect(await resolverIncerto('c1', 'e1', 'saiu', cliente)).toEqual({ ok: true });
    expect(linhas[0]?.status).toBe('enviada');
    expect(linhas[0]?.enviado_em).toBe(TENTATIVA);
    expect(linhas[0]?.atualizado_em).not.toBe(TENTATIVA);
    expect(chamadas[0]?.filtros).toEqual({
      id: 'e1',
      conta_id: 'c1',
      status: 'incerto',
      atualizado_em: TENTATIVA,
    });
  });

  it('nao_saiu: muda incerto para falhou sem mexer em enviado_em', async () => {
    const linhas = [incerta()];
    const { cliente, chamadas } = clienteFalso(linhas);
    expect(await resolverIncerto('c1', 'e1', 'nao_saiu', cliente)).toEqual({ ok: true });
    expect(linhas[0]?.status).toBe('falhou');
    expect(linhas[0]?.enviado_em).toBeNull();
    expect(chamadas[0]?.valores).not.toHaveProperty('enviado_em');
  });

  it('atualizado_em que mudou no meio: nada muda e sinaliza conflito', async () => {
    const linhas = [incerta()];
    const { cliente } = clienteFalso(linhas, null, (l) => {
      if (l[0]) l[0].atualizado_em = '2026-12-14T10:05:00.000Z';
    });
    expect(await resolverIncerto('c1', 'e1', 'saiu', cliente)).toEqual({ ok: false });
    expect(linhas[0]?.status).toBe('incerto');
    expect(linhas[0]?.enviado_em).toBeNull();
  });

  it('linha de outra Conta não muda e sinaliza conflito', async () => {
    const linhas = [incerta({ conta_id: 'outra' })];
    const { cliente, chamadas } = clienteFalso(linhas);
    expect(await resolverIncerto('c1', 'e1', 'saiu', cliente)).toEqual({ ok: false });
    expect(linhas[0]?.status).toBe('incerto');
    expect(chamadas).toEqual([]);
  });

  it.each(['enviada', 'falhou', 'na_fila', 'entregue'])(
    'linha em %s não muda e sinaliza conflito',
    async (status) => {
      const linhas = [incerta({ status })];
      const { cliente } = clienteFalso(linhas);
      expect(await resolverIncerto('c1', 'e1', 'nao_saiu', cliente)).toEqual({ ok: false });
      expect(linhas[0]?.status).toBe(status);
    },
  );

  it('propaga erro do banco', async () => {
    const { cliente } = clienteFalso([], 'falha');
    await expect(resolverIncerto('c1', 'e1', 'saiu', cliente)).rejects.toThrow('falha');
  });
});

describe('lerResultadoIncerto', () => {
  it('aceita saiu e nao_saiu', () => {
    expect(lerResultadoIncerto({ resultado: 'saiu' })).toBe('saiu');
    expect(lerResultadoIncerto({ resultado: 'nao_saiu' })).toBe('nao_saiu');
  });

  it.each([null, undefined, 'saiu', [], {}, { resultado: 'reenviar' }, { resultado: 1 }])(
    'recusa corpo inválido %j',
    (corpo) => {
      expect(lerResultadoIncerto(corpo)).toBeNull();
    },
  );
});
