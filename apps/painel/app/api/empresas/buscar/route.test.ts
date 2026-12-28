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
