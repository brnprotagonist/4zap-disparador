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

function empresasValidas(quantidade: number) {
  return Array.from({ length: quantidade }, (_, indice) => ({
    cnpj: String(indice + 1).padStart(14, '0'),
    razaoSocial: `Empresa ${indice + 1}`,
  }));
}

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

  it('salva 3 páginas de 50 numa única Lista com todas as 150 empresas', async () => {
    const empresas = empresasValidas(150);
    salvarEmpresasNaLista.mockResolvedValue({
      listaId: 'lista-1',
      nome: 'Padarias',
      quantidade: 150,
    });

    const resposta = await POST(pedido({ nomeLista: 'Padarias', empresas }));

    expect(resposta.status).toBe(201);
    expect(salvarEmpresasNaLista).toHaveBeenCalledOnce();
    expect(salvarEmpresasNaLista).toHaveBeenCalledWith(
      'conta-1',
      'Padarias',
      expect.arrayContaining([
        expect.objectContaining({ cnpj: '00000000000001' }),
        expect.objectContaining({ cnpj: '00000000000050' }),
        expect.objectContaining({ cnpj: '00000000000051' }),
        expect.objectContaining({ cnpj: '00000000000100' }),
        expect.objectContaining({ cnpj: '00000000000101' }),
        expect.objectContaining({ cnpj: '00000000000150' }),
      ]),
    );
    const enviadas = salvarEmpresasNaLista.mock.calls[0]?.[2] as unknown[];
    expect(enviadas).toHaveLength(150);
    expect(await resposta.json()).toMatchObject({ id: 'lista-1', quantidade: 150 });
  });

  it('não tem teto de 200 empresas por chamada: 300 vão numa Lista só', async () => {
    const empresas = empresasValidas(300);
    salvarEmpresasNaLista.mockResolvedValue({
      listaId: 'lista-1',
      nome: 'Padarias',
      quantidade: 300,
    });

    const resposta = await POST(pedido({ nomeLista: 'Padarias', empresas }));

    expect(resposta.status).toBe(201);
    expect(salvarEmpresasNaLista).toHaveBeenCalledOnce();
    const enviadas = salvarEmpresasNaLista.mock.calls[0]?.[2] as unknown[];
    expect(enviadas).toHaveLength(300);
  });
});
