import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const obterContaIdDoUsuario = vi.fn();
const contaTemRecursoOuNao = vi.fn();
const redirect = vi.fn((url: string): never => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
const notFound = vi.fn((): never => {
  throw new Error('NEXT_NOT_FOUND');
});

vi.mock('next/navigation', () => ({ redirect, notFound }));
vi.mock('@/lib/supabase/server', () => ({ getUsuarioAtual }));
vi.mock('@/lib/empresas/servidor', () => ({ obterContaIdDoUsuario }));
vi.mock('@/lib/conta/acesso', () => ({ contaTemRecursoOuNao }));

const { default: PaginaEmpresas } = await import('./page');

beforeEach(() => {
  vi.clearAllMocks();
  getUsuarioAtual.mockResolvedValue({ id: 'u1' });
  obterContaIdDoUsuario.mockResolvedValue({ situacao: 'ok', contaId: 'conta-1' });
  contaTemRecursoOuNao.mockResolvedValue(true);
});

describe('/empresas', () => {
  it('redireciona para /listas?buscar=1 quando a Conta tem busca_cnpj', async () => {
    await expect(PaginaEmpresas()).rejects.toThrow('NEXT_REDIRECT:/listas?buscar=1');
    expect(contaTemRecursoOuNao).toHaveBeenCalledWith('conta-1', 'busca_cnpj');
    expect(notFound).not.toHaveBeenCalled();
  });

  it('responde 404 quando a Conta não tem busca_cnpj', async () => {
    contaTemRecursoOuNao.mockResolvedValue(false);
    await expect(PaginaEmpresas()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(redirect).not.toHaveBeenCalledWith('/listas?buscar=1');
  });

  it('mantém o 404 para Conta bloqueada', async () => {
    obterContaIdDoUsuario.mockResolvedValue({ situacao: 'bloqueada' });
    await expect(PaginaEmpresas()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(contaTemRecursoOuNao).not.toHaveBeenCalled();
  });

  it('sem login, continua mandando para /login', async () => {
    getUsuarioAtual.mockResolvedValue(null);
    await expect(PaginaEmpresas()).rejects.toThrow('NEXT_REDIRECT:/login');
  });
});
