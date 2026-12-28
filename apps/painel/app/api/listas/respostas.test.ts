import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const obterContaIdDoUsuario = vi.fn();
const importarCsv = vi.fn();
const salvarListaLimpa = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ getUsuarioAtual }));
vi.mock('@/lib/conta/acesso', () => ({
  MENSAGEM_CONTA_BLOQUEADA: 'Esta conta está bloqueada. Fale com o suporte.',
}));
vi.mock('@/lib/listas/servidor', () => ({
  obterContaIdDoUsuario,
  importarCsv,
  salvarListaLimpa,
}));

const importar = await import('./importar/route');
const salvar = await import('./salvar-lista-limpa/route');

function pedido(corpo: unknown): Request {
  return new Request('http://localhost/api/listas', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  getUsuarioAtual.mockResolvedValue({ id: 'u1' });
  obterContaIdDoUsuario.mockResolvedValue({ situacao: 'ok', contaId: 'conta-1' });
});

describe('respostas de importar e salvar lista limpa', () => {
  it('importar devolve 201 com o id da Lista nova e todos os campos', async () => {
    importarCsv.mockResolvedValue({
      aceitas: [{ cnpj: '11222333000181' }],
      recusadas: [],
      totalLinhas: 1,
      listaId: 'L-nova',
      nomeLista: 'Importada',
      quantidadeImportada: 1,
    });
    const resposta = await importar.POST(
      pedido({ nomeLista: 'Importada', textoCsv: 'cnpj,razao_social,celular' }),
    );
    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toMatchObject({
      aceitas: [{ cnpj: '11222333000181' }],
      recusadas: [],
      totalLinhas: 1,
      listaId: 'L-nova',
      nomeLista: 'Importada',
      quantidadeImportada: 1,
    });
  });

  it('salvar lista limpa devolve 201 com o id da Lista nova e todos os campos', async () => {
    salvarListaLimpa.mockResolvedValue({
      listaId: 'L-nova',
      totalNaLista: 2,
      limpas: [],
      removidasPorRegra: [],
      meiNaoChecado: 0,
      nomeLista: 'Limpa',
    });
    const resposta = await salvar.POST(pedido({ listaId: 'L-origem', nomeLista: 'Limpa' }));
    expect(resposta.status).toBe(201);
    expect(await resposta.json()).toEqual({
      listaId: 'L-nova',
      totalNaLista: 2,
      limpas: [],
      removidasPorRegra: [],
      meiNaoChecado: 0,
      nomeLista: 'Limpa',
    });
  });
});
