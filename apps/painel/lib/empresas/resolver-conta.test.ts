import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clienteAdminFalso, type CenarioConta } from '../conta/fake-admin';

let cenario: CenarioConta;

vi.mock('server-only', () => ({}));
vi.mock('@4zap/empresas', () => ({
  ClienteCnpja: class {},
  ClienteIaFiltros: class {},
  configuracaoCnpjaDeAmbiente: () => ({}),
  configuracaoIaDeAmbiente: () => ({}),
}));
vi.mock('@/lib/supabase/server-admin', () => ({
  createAdminClient: () => clienteAdminFalso(cenario),
}));

const { obterContaIdDoUsuario } = await import('./servidor');

beforeEach(() => {
  cenario = { vinculo: { conta_id: 'conta-1' }, bloqueada: false };
});

describe('obterContaIdDoUsuario', () => {
  it('Conta livre: ok com o contaId', async () => {
    expect(await obterContaIdDoUsuario('u1')).toEqual({ situacao: 'ok', contaId: 'conta-1' });
  });

  it('sem vínculo: sem_conta', async () => {
    cenario.vinculo = null;
    expect(await obterContaIdDoUsuario('u1')).toEqual({ situacao: 'sem_conta' });
  });

  it('Conta bloqueada: bloqueada', async () => {
    cenario.bloqueada = true;
    expect(await obterContaIdDoUsuario('u1')).toEqual({ situacao: 'bloqueada' });
  });

  it('falha ao ler o bloqueio: bloqueada', async () => {
    cenario.falhaNoBloqueio = true;
    expect(await obterContaIdDoUsuario('u1')).toEqual({ situacao: 'bloqueada' });
  });
});
