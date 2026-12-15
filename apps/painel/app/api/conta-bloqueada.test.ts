import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const obterContaIdDoUsuario = vi.fn();
const resolverContaId = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  getUsuarioAtual,
  createSupabaseServerClient: async () => ({}),
}));
vi.mock('@/lib/conta/acesso', () => ({
  MENSAGEM_CONTA_BLOQUEADA: 'Esta conta está bloqueada. Fale com o suporte.',
}));
vi.mock('@/lib/listas/servidor', () => ({
  obterContaIdDoUsuario,
  listarListasDaConta: vi.fn(),
}));
vi.mock('@/lib/modelos/repositorio', () => ({
  resolverContaId,
  inserirModelo: vi.fn(),
  listarModelos: vi.fn(),
}));
vi.mock('@/lib/campanhas/servidor', () => ({
  criarCampanha: vi.fn(),
  lerUsoKapsoMes: vi.fn(),
  listarCampanhasDaConta: vi.fn(),
  listarOpcoesDaCampanha: vi.fn(),
}));
vi.mock('@/lib/modelos/canal-servidor', () => ({ obterCanalEModo: vi.fn() }));
vi.mock('@/lib/modelos/atualizacao', () => ({ atualizarModelosPendentes: vi.fn() }));
vi.mock('@/lib/numero/servidor', () => ({ carregarNumero: vi.fn() }));
vi.mock('@/lib/modelos/servico', () => ({ submeterModelo: vi.fn() }));
vi.mock('@/lib/modelos/validacao', () => ({ validarModelo: vi.fn() }));
vi.mock('@/lib/campanhas/custo', () => ({ calcularCustoPrevisto: vi.fn() }));
vi.mock('@/lib/campanhas/validacao', () => ({ validarCampanha: vi.fn() }));

const listas = await import('./listas/route');
const modelos = await import('./modelos/route');
const campanhas = await import('./campanhas/route');
const numero = await import('./numero/route');

const BLOQUEADA = { situacao: 'bloqueada' };
const MENSAGEM = 'Esta conta está bloqueada. Fale com o suporte.';

beforeEach(() => {
  vi.resetAllMocks();
  getUsuarioAtual.mockResolvedValue({ id: 'u1' });
  obterContaIdDoUsuario.mockResolvedValue(BLOQUEADA);
  resolverContaId.mockResolvedValue(BLOQUEADA);
});

describe('Conta bloqueada: as rotas do painel respondem 403', () => {
  it('listas', async () => {
    const resposta = await listas.GET();
    expect(resposta.status).toBe(403);
    expect(((await resposta.json()) as { erro: string }).erro).toBe(MENSAGEM);
  });

  it('modelos', async () => {
    const resposta = await modelos.GET();
    expect(resposta.status).toBe(403);
    expect(((await resposta.json()) as { erros: string[] }).erros).toEqual([MENSAGEM]);
  });

  it('campanhas', async () => {
    const resposta = await campanhas.GET();
    expect(resposta.status).toBe(403);
    expect(((await resposta.json()) as { erros: string[] }).erros).toEqual([MENSAGEM]);
  });

  it('número', async () => {
    expect((await numero.GET()).status).toBe(403);
  });

  it('sem Conta continua 403, com a mensagem antiga', async () => {
    obterContaIdDoUsuario.mockResolvedValue({ situacao: 'sem_conta' });
    const resposta = await listas.GET();
    expect(resposta.status).toBe(403);
    expect(((await resposta.json()) as { erro: string }).erro).toBe('Usuário sem Conta vinculada.');
  });
});
