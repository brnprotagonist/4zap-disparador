import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const ehAdminPlataforma = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ getUsuarioAtual }));
vi.mock('@/lib/admin/servidor', () => ({ ehAdminPlataforma }));
// Como no Next: redirect e notFound interrompem a renderização lançando.
vi.mock('next/navigation', () => ({
  redirect: (destino: string) => {
    throw new Error(`REDIRECT:${destino}`);
  },
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));

const { exigirAdminOuNotFound } = await import('./guarda');

beforeEach(() => {
  vi.resetAllMocks();
});

describe('exigirAdminOuNotFound (guarda da página /admin)', () => {
  it('sem login vai para /login, sem consultar admin', async () => {
    getUsuarioAtual.mockResolvedValue(null);
    await expect(exigirAdminOuNotFound()).rejects.toThrow('REDIRECT:/login');
    expect(ehAdminPlataforma).not.toHaveBeenCalled();
  });

  it('quem não é admin recebe notFound (404, não 403)', async () => {
    getUsuarioAtual.mockResolvedValue({ id: 'u1' });
    ehAdminPlataforma.mockResolvedValue(false);
    await expect(exigirAdminOuNotFound()).rejects.toThrow('NOT_FOUND');
    expect(ehAdminPlataforma).toHaveBeenCalledWith('u1');
  });

  it('falha ao conferir admin também vira notFound', async () => {
    getUsuarioAtual.mockResolvedValue({ id: 'u1' });
    ehAdminPlataforma.mockRejectedValue(new Error('banco fora'));
    await expect(exigirAdminOuNotFound()).rejects.toThrow('NOT_FOUND');
  });

  it('admin passa e a função devolve o id do usuário', async () => {
    getUsuarioAtual.mockResolvedValue({ id: 'admin-1' });
    ehAdminPlataforma.mockResolvedValue(true);
    await expect(exigirAdminOuNotFound()).resolves.toBe('admin-1');
  });
});
