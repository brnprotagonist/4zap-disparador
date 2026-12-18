import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const obterContaIdDoUsuario = vi.fn();
const resolverIncerto = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ getUsuarioAtual }));
vi.mock('@/lib/conta/acesso', () => ({ MENSAGEM_CONTA_BLOQUEADA: 'bloqueada' }));
vi.mock('@/lib/listas/servidor', () => ({ obterContaIdDoUsuario }));
vi.mock('@/lib/campanhas/incerto', () => ({
  // Mesma regra do módulo real: só "saiu" e "nao_saiu" valem.
  lerResultadoIncerto: (corpo: { resultado?: unknown } | null) =>
    corpo?.resultado === 'saiu' || corpo?.resultado === 'nao_saiu' ? corpo.resultado : null,
  resolverIncerto,
}));

const { POST } = await import('./route');

const contexto = { params: Promise.resolve({ id: 'e1' }) };
const pedido = (corpo: string) => new Request('http://x/resolver', { method: 'POST', body: corpo });

beforeEach(() => {
  vi.resetAllMocks();
  getUsuarioAtual.mockResolvedValue({ id: 'u1' });
  obterContaIdDoUsuario.mockResolvedValue({ situacao: 'ok', contaId: 'c1' });
});

describe('POST /api/campanhas/envios/[id]/resolver', () => {
  it.each(['{"resultado":"reenviar"}', '{}', 'não é json'])(
    'corpo inválido %s responde 422',
    async (corpo) => {
      const resposta = await POST(pedido(corpo), contexto);
      expect(resposta.status).toBe(422);
      expect(resolverIncerto).not.toHaveBeenCalled();
    },
  );

  it('corpo válido resolve', async () => {
    resolverIncerto.mockResolvedValue({ ok: true });
    const resposta = await POST(pedido('{"resultado":"saiu"}'), contexto);
    expect(resposta.status).toBe(200);
    expect(resolverIncerto).toHaveBeenCalledWith('c1', 'e1', 'saiu');
  });

  it('conflito responde 409', async () => {
    resolverIncerto.mockResolvedValue({ ok: false });
    const resposta = await POST(pedido('{"resultado":"nao_saiu"}'), contexto);
    expect(resposta.status).toBe(409);
  });
});
