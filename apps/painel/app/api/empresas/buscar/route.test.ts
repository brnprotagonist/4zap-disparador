import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const obterContaIdDoUsuario = vi.fn();
const contaTemRecursoOuNao = vi.fn();
const obterClienteCnpja = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ getUsuarioAtual }));
vi.mock('@/lib/conta/acesso', () => ({
  MENSAGEM_CONTA_BLOQUEADA: 'Esta conta está bloqueada. Fale com o suporte.',
  contaTemRecursoOuNao,
}));
vi.mock('@/lib/empresas/servidor', () => ({
  obterContaIdDoUsuario,
  obterClienteCnpja,
}));

const buscar = await import('./route');

function pedido(corpo: unknown): Request {
  return new Request('http://localhost/api/empresas/buscar', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  getUsuarioAtual.mockResolvedValue({ id: 'u1' });
  obterContaIdDoUsuario.mockResolvedValue({ situacao: 'ok', contaId: 'conta-1' });
  contaTemRecursoOuNao.mockResolvedValue(true);
  obterClienteCnpja.mockReturnValue({
    pesquisar: vi.fn().mockResolvedValue({ empresas: [], total: 0 }),
    lerUso: vi.fn().mockReturnValue({}),
  });
});

describe('POST /api/empresas/buscar com CNAE fora da tabela oficial', () => {
  it('responde 400 nomeando o código e não chama o CNPJá', async () => {
    const resposta = await buscar.POST(
      pedido({ cnaes: ['4711302', '9999999'], cidades: ['Campinas'] }),
    );

    expect(resposta.status).toBe(400);
    const corpo = (await resposta.json()) as { erro: string };
    expect(corpo.erro).toContain('9999999');
    expect(corpo.erro).toMatch(/não encontrado/i);
    expect(obterClienteCnpja).not.toHaveBeenCalled();
  });

  it('busca normalmente quando os códigos existem na tabela', async () => {
    const resposta = await buscar.POST(pedido({ cnaes: ['4711302'] }));

    expect(resposta.status).toBe(200);
    expect(obterClienteCnpja).toHaveBeenCalledOnce();
  });
});

describe('POST /api/empresas/buscar com cursor', () => {
  it('recusa cursor inválido com 400 e não chama o CNPJá', async () => {
    for (const cursor of ['http://outro.host/x', '../x', '', 123, 'a'.repeat(257)]) {
      const resposta = await buscar.POST(pedido({ cnaes: ['4711302'], cursor }));
      expect(resposta.status).toBe(400);
    }
    expect(obterClienteCnpja).not.toHaveBeenCalled();
  });

  it('continua exigindo login, Conta e permissão busca ao mandar cursor', async () => {
    getUsuarioAtual.mockResolvedValue(null);
    expect((await buscar.POST(pedido({ cnaes: ['4711302'], cursor: 'abc123' }))).status).toBe(401);

    getUsuarioAtual.mockResolvedValue({ id: 'u1' });
    obterContaIdDoUsuario.mockResolvedValue({ situacao: 'bloqueada' });
    expect((await buscar.POST(pedido({ cnaes: ['4711302'], cursor: 'abc123' }))).status).toBe(403);

    obterContaIdDoUsuario.mockResolvedValue({ situacao: 'ok', contaId: 'conta-1' });
    contaTemRecursoOuNao.mockResolvedValue(false);
    expect((await buscar.POST(pedido({ cnaes: ['4711302'], cursor: 'abc123' }))).status).toBe(404);
    expect(obterClienteCnpja).not.toHaveBeenCalled();
  });

  it('repassa o cursor ao CNPJá e devolve o nextCursor', async () => {
    const pesquisar = vi.fn().mockResolvedValue({
      empresas: [],
      total: 610,
      nextCursor: 'proximo-cursor',
      consultasCacheEstimadas: 50,
    });
    obterClienteCnpja.mockReturnValue({
      pesquisar,
      lerUso: vi.fn().mockReturnValue({ requisicoes: 2 }),
    });

    const resposta = await buscar.POST(
      pedido({ cnaes: ['4711302'], limite: 50, cursor: 'cursor-atual' }),
    );

    expect(resposta.status).toBe(200);
    expect(pesquisar).toHaveBeenCalledWith(expect.objectContaining({ cursor: 'cursor-atual' }));
    const corpo = (await resposta.json()) as { nextCursor?: string; total: number };
    expect(corpo.nextCursor).toBe('proximo-cursor');
    expect(corpo.total).toBe(610);
  });

  it('primeira busca não manda cursor e omite nextCursor quando não há mais páginas', async () => {
    const pesquisar = vi
      .fn()
      .mockResolvedValue({ empresas: [], total: 1, consultasCacheEstimadas: 1 });
    obterClienteCnpja.mockReturnValue({
      pesquisar,
      lerUso: vi.fn().mockReturnValue({}),
    });

    const resposta = await buscar.POST(pedido({ cnaes: ['4711302'], limite: 50 }));

    expect(resposta.status).toBe(200);
    const filtros = pesquisar.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(filtros.cursor).toBeUndefined();
    expect(filtros.limite).toBe(50);
    const corpo = (await resposta.json()) as Record<string, unknown>;
    expect('nextCursor' in corpo).toBe(false);
  });
});
