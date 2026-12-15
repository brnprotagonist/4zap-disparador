import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({ createAdminClient: vi.fn() }));

const { lerResultadoIncerto, resolverIncerto } = await import('./incerto');

interface Linha {
  id: string;
  conta_id: string;
  status: string;
}

// Cliente falso: aplica o UPDATE só nas linhas que casam com todos os
// filtros .eq(), como o banco faria, e devolve as linhas alteradas.
function clienteFalso(linhas: Linha[], erro: string | null = null) {
  const chamadas: Array<{ valores: Record<string, unknown>; filtros: Record<string, unknown> }> =
    [];
  const cliente = {
    from(tabela: string) {
      expect(tabela).toBe('envios');
      return {
        update(valores: Record<string, unknown>) {
          const filtros: Record<string, unknown> = {};
          const consulta = {
            eq(coluna: string, valor: unknown) {
              filtros[coluna] = valor;
              return consulta;
            },
            async select() {
              chamadas.push({ valores, filtros });
              if (erro !== null) return { data: null, error: { message: erro } };
              const alteradas = linhas.filter((linha) =>
                Object.entries(filtros).every(
                  ([coluna, valor]) => linha[coluna as keyof Linha] === valor,
                ),
              );
              for (const linha of alteradas) linha.status = valores.status as string;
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

describe('resolverIncerto', () => {
  it('saiu: muda incerto para enviada', async () => {
    const linhas = [{ id: 'e1', conta_id: 'c1', status: 'incerto' }];
    const { cliente } = clienteFalso(linhas);
    expect(await resolverIncerto('c1', 'e1', 'saiu', cliente)).toEqual({ ok: true });
    expect(linhas[0]?.status).toBe('enviada');
  });

  it('nao_saiu: muda incerto para falhou', async () => {
    const linhas = [{ id: 'e1', conta_id: 'c1', status: 'incerto' }];
    const { cliente } = clienteFalso(linhas);
    expect(await resolverIncerto('c1', 'e1', 'nao_saiu', cliente)).toEqual({ ok: true });
    expect(linhas[0]?.status).toBe('falhou');
  });

  it('filtra conta_id, id e status incerto na própria consulta', async () => {
    const { cliente, chamadas } = clienteFalso([{ id: 'e1', conta_id: 'c1', status: 'incerto' }]);
    await resolverIncerto('c1', 'e1', 'saiu', cliente);
    expect(chamadas[0]?.filtros).toEqual({ id: 'e1', conta_id: 'c1', status: 'incerto' });
  });

  it('linha de outra Conta não muda e sinaliza conflito', async () => {
    const linhas = [{ id: 'e1', conta_id: 'outra', status: 'incerto' }];
    const { cliente } = clienteFalso(linhas);
    expect(await resolverIncerto('c1', 'e1', 'saiu', cliente)).toEqual({ ok: false });
    expect(linhas[0]?.status).toBe('incerto');
  });

  it.each(['enviada', 'falhou', 'na_fila', 'entregue'])(
    'linha em %s não muda e sinaliza conflito',
    async (status) => {
      const linhas = [{ id: 'e1', conta_id: 'c1', status }];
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
