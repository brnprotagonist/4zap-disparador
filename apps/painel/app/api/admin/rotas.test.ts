import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const ehAdminPlataforma = vi.fn();
const definirBloqueio = vi.fn();
const definirRecurso = vi.fn();

vi.mock('@/lib/supabase/server', () => ({ getUsuarioAtual }));
vi.mock('@/lib/admin/servidor', () => ({ ehAdminPlataforma, definirBloqueio, definirRecurso }));

const bloqueio = await import('./contas/[id]/bloqueio/route');
const recursos = await import('./contas/[id]/recursos/route');

const CONTA = '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b';

function pedido(corpo: unknown, bruto = false): Request {
  return new Request('http://localhost/api/admin', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: bruto ? (corpo as string) : JSON.stringify(corpo),
  });
}
const params = (id: string = CONTA) => ({ params: Promise.resolve({ id }) });

const rotas: [string, (corpo: unknown, id?: string) => Promise<Response>, unknown][] = [
  ['bloqueio', (corpo, id) => bloqueio.POST(pedido(corpo), params(id)), { bloquear: true }],
  [
    'recursos',
    (corpo, id) => recursos.POST(pedido(corpo), params(id)),
    { recurso: 'busca_cnpj', ativo: true },
  ],
];

beforeEach(() => {
  vi.resetAllMocks();
  getUsuarioAtual.mockResolvedValue({ id: 'admin-1' });
  ehAdminPlataforma.mockResolvedValue(true);
  definirBloqueio.mockResolvedValue(undefined);
  definirRecurso.mockResolvedValue(undefined);
});

describe.each(rotas)('POST /api/admin/contas/[id]/%s', (_nome, chamar, corpoValido) => {
  it('401 sem usuário, sem consultar admin nem mexer na Conta', async () => {
    getUsuarioAtual.mockResolvedValue(null);
    expect((await chamar(corpoValido)).status).toBe(401);
    expect(ehAdminPlataforma).not.toHaveBeenCalled();
    expect(definirBloqueio).not.toHaveBeenCalled();
    expect(definirRecurso).not.toHaveBeenCalled();
  });

  it('404 para quem não é admin, conferindo o admin a cada chamada', async () => {
    ehAdminPlataforma.mockResolvedValue(false);
    expect((await chamar(corpoValido)).status).toBe(404);
    expect((await chamar(corpoValido)).status).toBe(404);
    expect(ehAdminPlataforma).toHaveBeenCalledTimes(2);
    expect(ehAdminPlataforma).toHaveBeenCalledWith('admin-1');
    expect(definirBloqueio).not.toHaveBeenCalled();
    expect(definirRecurso).not.toHaveBeenCalled();
  });

  it('404 se a conferência de admin falhar (nunca libera)', async () => {
    ehAdminPlataforma.mockRejectedValue(new Error('banco fora'));
    expect((await chamar(corpoValido)).status).toBe(404);
    expect(definirBloqueio).not.toHaveBeenCalled();
    expect(definirRecurso).not.toHaveBeenCalled();
  });

  it('400 com id que não é uuid', async () => {
    expect((await chamar(corpoValido, 'abc')).status).toBe(400);
  });

  it('400 com corpo que não é JSON', async () => {
    const resposta =
      _nome === 'bloqueio'
        ? await bloqueio.POST(pedido('{nao-json', true), params())
        : await recursos.POST(pedido('{nao-json', true), params());
    expect(resposta.status).toBe(400);
  });
});

describe('POST /api/admin/contas/[id]/bloqueio', () => {
  it.each([{}, { bloquear: 'sim' }, { bloquear: 1 }, null, []])(
    '400 com corpo %j',
    async (corpo) => {
      expect((await bloqueio.POST(pedido(corpo), params())).status).toBe(400);
      expect(definirBloqueio).not.toHaveBeenCalled();
    },
  );

  it('200 para admin: bloquear chama definirBloqueio(conta, true)', async () => {
    const resposta = await bloqueio.POST(pedido({ bloquear: true }), params());
    expect(resposta.status).toBe(200);
    expect(definirBloqueio).toHaveBeenCalledWith(CONTA, true);
  });

  it('200 para admin: desbloquear chama definirBloqueio(conta, false)', async () => {
    expect((await bloqueio.POST(pedido({ bloquear: false }), params())).status).toBe(200);
    expect(definirBloqueio).toHaveBeenCalledWith(CONTA, false);
  });

  it('404 quando a Conta não existe; 500 em outra falha', async () => {
    definirBloqueio.mockRejectedValueOnce(
      new Error('Falha ao bloquear a Conta: Conta não encontrada.'),
    );
    expect((await bloqueio.POST(pedido({ bloquear: true }), params())).status).toBe(404);
    definirBloqueio.mockRejectedValueOnce(new Error('Falha ao bloquear a Conta: timeout'));
    expect((await bloqueio.POST(pedido({ bloquear: true }), params())).status).toBe(500);
  });
});

describe('POST /api/admin/contas/[id]/recursos', () => {
  it.each([
    {},
    { recurso: 'busca_cnpj' },
    { ativo: true },
    { recurso: 'outro', ativo: true },
    { recurso: 'busca_cnpj', ativo: 'sim' },
    null,
  ])('400 com corpo %j', async (corpo) => {
    expect((await recursos.POST(pedido(corpo), params())).status).toBe(400);
    expect(definirRecurso).not.toHaveBeenCalled();
  });

  it('200 para admin: ligar chama definirRecurso(conta, busca_cnpj, true)', async () => {
    const resposta = await recursos.POST(pedido({ recurso: 'busca_cnpj', ativo: true }), params());
    expect(resposta.status).toBe(200);
    expect(definirRecurso).toHaveBeenCalledWith(CONTA, 'busca_cnpj', true);
  });

  it('200 para admin: desligar chama definirRecurso(conta, busca_cnpj, false)', async () => {
    expect(
      (await recursos.POST(pedido({ recurso: 'busca_cnpj', ativo: false }), params())).status,
    ).toBe(200);
    expect(definirRecurso).toHaveBeenCalledWith(CONTA, 'busca_cnpj', false);
  });

  it('500 quando gravar falha', async () => {
    definirRecurso.mockRejectedValueOnce(new Error('Falha ao conceder o recurso: fk'));
    expect(
      (await recursos.POST(pedido({ recurso: 'busca_cnpj', ativo: true }), params())).status,
    ).toBe(500);
  });
});
