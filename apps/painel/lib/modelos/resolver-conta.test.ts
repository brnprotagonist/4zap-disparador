import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clienteAdminFalso, type CenarioConta } from '../conta/fake-admin';

let cenario: CenarioConta;

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({
  createAdminClient: () => clienteAdminFalso(cenario),
}));

const { resolverContaId } = await import('./repositorio');

// O resolvedor de modelos lê o vínculo pelo cliente da sessão do usuário.
function clienteDaSessao() {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          limit: async () => ({ data: cenario.vinculo ? [cenario.vinculo] : [], error: null }),
        }),
      }),
    }),
  } as never;
}

beforeEach(() => {
  cenario = { vinculo: { conta_id: 'conta-1' }, bloqueada: false };
});

describe('resolverContaId (modelos)', () => {
  it('Conta livre: ok com o contaId', async () => {
    expect(await resolverContaId(clienteDaSessao(), 'u1')).toEqual({
      situacao: 'ok',
      contaId: 'conta-1',
    });
  });

  it('sem vínculo: sem_conta', async () => {
    cenario.vinculo = null;
    expect(await resolverContaId(clienteDaSessao(), 'u1')).toEqual({ situacao: 'sem_conta' });
  });

  it('Conta bloqueada: bloqueada', async () => {
    cenario.bloqueada = true;
    expect(await resolverContaId(clienteDaSessao(), 'u1')).toEqual({ situacao: 'bloqueada' });
  });
});
