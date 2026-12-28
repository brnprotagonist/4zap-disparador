import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErroPedido, SessaoExpirada, pedirJson } from './pedir-json';

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function redirecionadaParaLogin(): Response {
  const resposta = json({ redirected: true });
  return {
    ok: true,
    status: 200,
    redirected: true,
    url: 'http://localhost:3000/login?next=%2Fnumero',
    headers: resposta.headers,
    text: () => resposta.text(),
  } as Response;
}

function instalarJanela(caminho: string, busca = '') {
  const assign = vi.fn();
  vi.stubGlobal('window', {
    location: {
      href: `http://localhost:3000${caminho}${busca}`,
      pathname: caminho,
      search: busca,
      assign,
    },
  });
  return assign;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('pedirJson', () => {
  it('devolve o JSON quando a resposta é 200 e JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ campanhas: [] })));
    await expect(pedirJson('/api/campanhas')).resolves.toEqual({ campanhas: [] });
  });

  it('envia corpo e método escolhidos, incluindo PUT e AbortSignal', async () => {
    const fetchFalso = vi.fn().mockResolvedValue(json({ ok: true }));
    vi.stubGlobal('fetch', fetchFalso);
    const controlador = new AbortController();
    await pedirJson(
      '/api/numero/perfil',
      { logo: true },
      {
        method: 'PUT',
        signal: controlador.signal,
      },
    );
    expect(fetchFalso).toHaveBeenCalledWith(
      '/api/numero/perfil',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ logo: true }),
        signal: controlador.signal,
      }),
    );
  });

  it('lança ErroPedido com erros[] e mensagem do servidor quando a resposta falha', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockImplementation(async () => json({ erros: ['Nome inválido.', 'Texto vazio.'] }, 422)),
    );
    await expect(pedirJson('/api/modelos', { nome: '' })).rejects.toMatchObject({
      name: 'ErroPedido',
      message: 'Nome inválido.',
      erros: ['Nome inválido.', 'Texto vazio.'],
    });
    const erro = await pedirJson('/api/listas').catch((falha: unknown) => falha);
    expect(erro).toBeInstanceOf(ErroPedido);
  });

  it('lança SessaoExpirada e manda para /login?next=<caminho atual> quando redireciona ao login', async () => {
    const assign = instalarJanela('/numero', '?aba=1');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(redirecionadaParaLogin()));
    await expect(pedirJson('/api/numero')).rejects.toBeInstanceOf(SessaoExpirada);
    expect(assign).toHaveBeenCalledWith('/login?next=%2Fnumero%3Faba%3D1');
  });

  it('lança SessaoExpirada quando recebe HTML com status 200', async () => {
    const assign = instalarJanela('/campanhas');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<!doctype html><html><body>Entrar no 4zap</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
      ),
    );
    await expect(pedirJson('/api/campanhas')).rejects.toBeInstanceOf(SessaoExpirada);
    expect(assign).toHaveBeenCalledWith('/login?next=%2Fcampanhas');
  });

  it('trata um 504 em HTML como erro do pedido, sem mandar para o login', async () => {
    const assign = instalarJanela('/campanhas');
    const html = { status: 504, headers: { 'Content-Type': 'text/html' } };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html></html>', html)));
    await expect(pedirJson('/api/campanhas', {})).rejects.toBeInstanceOf(ErroPedido);
    expect(assign).not.toHaveBeenCalled();
  });

  it('lança SessaoExpirada quando o corpo se diz JSON mas não é', async () => {
    const assign = instalarJanela('/listas');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response('<html>login</html>', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    await expect(pedirJson('/api/listas')).rejects.toBeInstanceOf(SessaoExpirada);
    expect(assign).toHaveBeenCalledWith('/login?next=%2Flistas');
  });

  it('usa a mensagem padrão do chamador quando o servidor não manda erro', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => json({}, 500)),
    );
    await expect(
      pedirJson('/api/numero', undefined, { erroPadrao: 'Não foi possível carregar o Número.' }),
    ).rejects.toThrow('Não foi possível carregar o Número.');
    await expect(
      pedirJson('/api/listas', undefined, { erroPadrao: (status) => `HTTP ${status}` }),
    ).rejects.toThrow('HTTP 500');
  });
});
