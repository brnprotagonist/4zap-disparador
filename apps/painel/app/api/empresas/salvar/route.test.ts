import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const obterContaIdDoUsuario = vi.fn();
const contaTemRecursoOuNao = vi.fn();
const salvarEmpresasNaLista = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ getUsuarioAtual }));
vi.mock('@/lib/conta/acesso', () => ({
  MENSAGEM_CONTA_BLOQUEADA: 'Esta conta está bloqueada. Fale com o suporte.',
  contaTemRecursoOuNao,
}));
vi.mock('@/lib/empresas/servidor', () => ({
  obterContaIdDoUsuario,
  salvarEmpresasNaLista,
  validarEmpresasParaSalvar: (valor: unknown) => (Array.isArray(valor) ? valor : []),
}));

const { POST } = await import('./route');

function pedido(corpo: unknown): Request {
  return new Request('http://localhost/api/empresas/salvar', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  getUsuarioAtual.mockResolvedValue({ id: 'u1' });
  obterContaIdDoUsuario.mockResolvedValue({ situacao: 'ok', contaId: 'conta-1' });
  contaTemRecursoOuNao.mockResolvedValue(true);
  salvarEmpresasNaLista.mockResolvedValue({
    listaId: 'lista-1',
    nome: 'Padarias',
    quantidade: 2,
  });
});

describe('POST /api/empresas/salvar', () => {
  it('devolve o id da Lista junto de todos os campos que já existiam', async () => {
    const resposta = await POST(
      pedido({ nomeLista: 'Padarias', empresas: [{ cnpj: '11222333000181' }] }),
    );

    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toEqual({
      id: 'lista-1',
      listaId: 'lista-1',
      nome: 'Padarias',
      quantidade: 2,
    });
  });
});
