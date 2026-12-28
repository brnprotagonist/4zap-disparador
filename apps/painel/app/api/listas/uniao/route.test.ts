import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const obterContaIdDoUsuario = vi.fn();
const criarListaUniao = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ getUsuarioAtual }));
vi.mock('@/lib/conta/acesso', () => ({
  MENSAGEM_CONTA_BLOQUEADA: 'Esta conta está bloqueada. Fale com o suporte.',
}));
vi.mock('@/lib/listas/servidor', () => ({ obterContaIdDoUsuario, criarListaUniao }));

const { POST } = await import('./route');

function pedido(corpo: unknown): Request {
  return new Request('http://localhost/api/listas/uniao', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
}

const pedidoCru = (corpo: string) =>
  new Request('http://localhost/api/listas/uniao', { method: 'POST', body: corpo });

beforeEach(() => {
  vi.resetAllMocks();
  getUsuarioAtual.mockResolvedValue({ id: 'u1' });
  obterContaIdDoUsuario.mockResolvedValue({ situacao: 'ok', contaId: 'conta-1' });
  criarListaUniao.mockResolvedValue({ id: 'L-nova', nome: 'União', quantidadeEmpresas: 3 });
});

describe('POST /api/listas/uniao', () => {
  it('responde 401 sem usuário', async () => {
    getUsuarioAtual.mockResolvedValue(null);
    const resposta = await POST(pedido({ nome: 'União', listaIds: ['L1'] }));
    expect(resposta.status).toBe(401);
    expect(criarListaUniao).not.toHaveBeenCalled();
  });

  it('responde 403 com a mensagem de bloqueio ou sem Conta', async () => {
    obterContaIdDoUsuario.mockResolvedValue({ situacao: 'bloqueada' });
    const bloqueada = await POST(pedido({ nome: 'União', listaIds: ['L1'] }));
    expect(bloqueada.status).toBe(403);
    expect(((await bloqueada.json()) as { erro: string }).erro).toMatch(/bloqueada/);

    obterContaIdDoUsuario.mockResolvedValue({ situacao: 'sem_conta' });
    const semConta = await POST(pedido({ nome: 'União', listaIds: ['L1'] }));
    expect(semConta.status).toBe(403);
    expect(((await semConta.json()) as { erro: string }).erro).toBe('Usuário sem Conta vinculada.');
    expect(criarListaUniao).not.toHaveBeenCalled();
  });

  it('responde 422 para corpo inválido e para validação do servidor', async () => {
    const semJson = await POST(pedidoCru('não é json'));
    expect(semJson.status).toBe(422);
    expect(((await semJson.json()) as { erros: string[] }).erros).toHaveLength(1);

    criarListaUniao.mockRejectedValue(new Error('Dê um nome para a lista.'));
    const resposta = await POST(pedido({ nome: '', listaIds: [] }));
    expect(resposta.status).toBe(422);
    expect(((await resposta.json()) as { erros: string[] }).erros).toEqual([
      'Dê um nome para a lista.',
    ]);
  });

  it('cria a Lista e responde 201 com { lista }', async () => {
    const resposta = await POST(pedido({ nome: 'União', listaIds: ['L1', 'L2'] }));
    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toEqual({
      lista: { id: 'L-nova', nome: 'União', quantidadeEmpresas: 3 },
    });
    expect(criarListaUniao).toHaveBeenCalledWith('conta-1', 'União', ['L1', 'L2']);
  });
});
