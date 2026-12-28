import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const obterContaIdDoUsuario = vi.fn();
const marcarRespostasLidas = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ getUsuarioAtual }));
vi.mock('@/lib/conta/acesso', () => ({
  MENSAGEM_CONTA_BLOQUEADA: 'Esta conta está bloqueada. Fale com o suporte.',
}));
vi.mock('@/lib/listas/servidor', () => ({ obterContaIdDoUsuario }));
vi.mock('@/lib/respostas/servidor', () => ({ marcarRespostasLidas }));

const { POST } = await import('./route');

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';
const IDS_101 = Array.from({ length: 101 }, (_, indice) => {
  const sufixo = String(indice + 1).padStart(12, '0');
  return `00000000-0000-4000-8000-${sufixo}`;
});

const pedido = (corpo: unknown) =>
  new Request('http://x/api/respostas/lidas', {
    method: 'POST',
    body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  });

const errosDe = async (resposta: Response) =>
  ((await resposta.json()) as { erros: string[] }).erros;

beforeEach(() => {
  vi.resetAllMocks();
  getUsuarioAtual.mockResolvedValue({ id: 'u1' });
  obterContaIdDoUsuario.mockResolvedValue({ situacao: 'ok', contaId: 'c1' });
  marcarRespostasLidas.mockResolvedValue(1);
});

describe('POST /api/respostas/lidas', () => {
  it('sem sessão responde 401 com a lista de erros e não toca nas respostas', async () => {
    getUsuarioAtual.mockResolvedValue(null);
    const resposta = await POST(pedido({ respostaIds: [ID_A] }));
    expect(resposta.status).toBe(401);
    expect(await errosDe(resposta)).toHaveLength(1);
    expect(obterContaIdDoUsuario).not.toHaveBeenCalled();
    expect(marcarRespostasLidas).not.toHaveBeenCalled();
  });

  it('Conta bloqueada responde 403 com a mensagem de bloqueio', async () => {
    obterContaIdDoUsuario.mockResolvedValue({ situacao: 'bloqueada' });
    const resposta = await POST(pedido({ respostaIds: [ID_A] }));
    expect(resposta.status).toBe(403);
    expect(await errosDe(resposta)).toEqual(['Esta conta está bloqueada. Fale com o suporte.']);
    expect(marcarRespostasLidas).not.toHaveBeenCalled();
  });

  it('usuário sem Conta responde 403', async () => {
    obterContaIdDoUsuario.mockResolvedValue({ situacao: 'sem_conta' });
    const resposta = await POST(pedido({ respostaIds: [ID_A] }));
    expect(resposta.status).toBe(403);
    expect(await errosDe(resposta)).toEqual(['Usuário sem conta vinculada.']);
    expect(marcarRespostasLidas).not.toHaveBeenCalled();
  });

  it.each([
    ['json inválido', 'não é json'],
    ['sem respostaIds', {}],
    ['lista vazia', { respostaIds: [] }],
    ['acima de 100 ids', { respostaIds: IDS_101 }],
    ['id que não é UUID', { respostaIds: ['nao-e-uuid'] }],
    ['id que não é texto', { respostaIds: [123] }],
    ['respostaIds que não é lista', { respostaIds: ID_A }],
    ['corpo que é lista', [ID_A]],
    ['corpo nulo', null],
  ])('corpo inválido (%s) responde 422 sem marcar nada', async (_nome, corpo) => {
    const resposta = await POST(pedido(corpo));
    expect(resposta.status).toBe(422);
    const erros = await errosDe(resposta);
    expect(erros).toHaveLength(1);
    expect(erros[0]).toMatch(/1 a 100 UUIDs/);
    expect(marcarRespostasLidas).not.toHaveBeenCalled();
  });

  it('corpo válido marca só as respostas da Conta da sessão e devolve a contagem', async () => {
    marcarRespostasLidas.mockResolvedValue(2);
    const resposta = await POST(pedido({ respostaIds: [ID_A, ID_B] }));
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ lidas: 2 });
    expect(obterContaIdDoUsuario).toHaveBeenCalledWith('u1');
    expect(marcarRespostasLidas).toHaveBeenCalledTimes(1);
    expect(marcarRespostasLidas).toHaveBeenCalledWith('c1', [ID_A, ID_B]);
  });

  it('aceita exatamente 100 ids', async () => {
    const resposta = await POST(pedido({ respostaIds: IDS_101.slice(0, 100) }));
    expect(resposta.status).toBe(200);
    expect(marcarRespostasLidas).toHaveBeenCalledWith('c1', IDS_101.slice(0, 100));
  });

  it('falha do banco responde 500 com a mensagem em erros', async () => {
    marcarRespostasLidas.mockRejectedValue(new Error('banco fora do ar'));
    const resposta = await POST(pedido({ respostaIds: [ID_A] }));
    expect(resposta.status).toBe(500);
    expect(await errosDe(resposta)).toEqual(['banco fora do ar']);
  });
});
