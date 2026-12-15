import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const obterContaIdDoUsuario = vi.fn();
const contaTemRecursoOuNao = vi.fn();
const pesquisar = vi.fn();
const lerUso = vi.fn();
const converter = vi.fn();
const salvarEmpresasNaLista = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ getUsuarioAtual }));
vi.mock('@/lib/conta/acesso', () => ({
  MENSAGEM_CONTA_BLOQUEADA: 'Esta conta está bloqueada. Fale com o suporte.',
  contaTemRecursoOuNao,
}));
vi.mock('@/lib/empresas/servidor', () => ({
  obterContaIdDoUsuario,
  obterClienteCnpja: () => ({ pesquisar, lerUso }),
  obterClienteIaFiltros: () => ({ converter }),
  salvarEmpresasNaLista,
  validarEmpresasParaSalvar: (valor: unknown) => (Array.isArray(valor) ? valor : []),
}));

const buscar = await import('./buscar/route');
const frase = await import('./frase/route');
const salvar = await import('./salvar/route');
const uso = await import('./uso/route');

function pedido(corpo: unknown): Request {
  return new Request('http://localhost/api/empresas', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
}

const rotas: [string, () => Promise<Response>][] = [
  ['buscar', () => buscar.POST(pedido({ cnaes: ['4711302'] }))],
  ['frase', () => frase.POST(pedido({ frase: 'padarias em Curitiba' }))],
  ['salvar', () => salvar.POST(pedido({ nomeLista: 'Lista', empresas: [{ cnpj: '1' }] }))],
  ['uso', () => uso.GET()],
];

beforeEach(() => {
  vi.resetAllMocks();
  getUsuarioAtual.mockResolvedValue({ id: 'u1' });
  obterContaIdDoUsuario.mockResolvedValue({ situacao: 'ok', contaId: 'conta-1' });
  contaTemRecursoOuNao.mockResolvedValue(true);
  pesquisar.mockResolvedValue({ empresas: [], total: 0, consultasCacheEstimadas: 0 });
  lerUso.mockReturnValue({ consultas: 0 });
  converter.mockResolvedValue({
    filtros: { cnaes: [{ codigo: '1' }], cidades: [{ nome: 'Curitiba', uf: 'PR' }] },
    tokensEntrada: 1,
    tokensSaida: 1,
    custoEstimadoUsd: 0,
  });
  salvarEmpresasNaLista.mockResolvedValue({ listaId: 'l1', nome: 'Lista', quantidade: 1 });
});

describe.each(rotas)('/api/empresas/%s', (_nome, chamar) => {
  it('responde 404 sem o recurso busca_cnpj, sem tocar em CNPJá, IA ou banco', async () => {
    contaTemRecursoOuNao.mockResolvedValue(false);
    const resposta = await chamar();
    expect(resposta.status).toBe(404);
    expect(contaTemRecursoOuNao).toHaveBeenCalledWith('conta-1', 'busca_cnpj');
    expect(pesquisar).not.toHaveBeenCalled();
    expect(converter).not.toHaveBeenCalled();
    expect(salvarEmpresasNaLista).not.toHaveBeenCalled();
  });

  it('segue o fluxo atual com o recurso', async () => {
    const resposta = await chamar();
    expect(resposta.status).toBeLessThan(300);
  });

  it('responde 403 com a mensagem de bloqueio para Conta bloqueada', async () => {
    obterContaIdDoUsuario.mockResolvedValue({ situacao: 'bloqueada' });
    const resposta = await chamar();
    expect(resposta.status).toBe(403);
    expect(((await resposta.json()) as { erro: string }).erro).toMatch(/bloqueada/);
    expect(contaTemRecursoOuNao).not.toHaveBeenCalled();
  });

  it('responde 401 sem usuário', async () => {
    getUsuarioAtual.mockResolvedValue(null);
    expect((await chamar()).status).toBe(401);
  });
});

describe('/api/empresas/*: fluxo com o recurso', () => {
  it('buscar devolve a pesquisa; frase devolve filtros; salvar grava na Conta', async () => {
    expect(await (await buscar.POST(pedido({ cnaes: ['4711302'] }))).json()).toMatchObject({
      total: 0,
    });
    expect(pesquisar).toHaveBeenCalledOnce();
    expect(await (await frase.POST(pedido({ frase: 'x' }))).json()).toMatchObject({
      cidades: ['Curitiba'],
    });
    const salvo = await salvar.POST(pedido({ nomeLista: 'Lista', empresas: [{ cnpj: '1' }] }));
    expect(salvo.status).toBe(201);
    expect(salvarEmpresasNaLista.mock.calls[0]?.[0]).toBe('conta-1');
  });
});
