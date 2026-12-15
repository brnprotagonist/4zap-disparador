import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cliente = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('@supabase/ssr', () => ({
  createServerClient: () => ({ auth: { getUser: cliente.getUser }, rpc: cliente.rpc }),
}));

import { config } from '../../proxy';
import { updateSession } from './middleware';

const INEXISTENTE = '/__4zap_nao_existe';
const METODOS = ['GET', 'POST', 'PUT', 'DELETE'];

function requisicao(caminho: string, metodo = 'GET'): NextRequest {
  return new NextRequest(`https://painel.test${caminho}`, { method: metodo });
}

function reescritoPara(resposta: Response): string | null {
  const destino = resposta.headers.get('x-middleware-rewrite');
  return destino ? new URL(destino).pathname.replace(/(.)\/$/, '$1') : null;
}

function segue(resposta: Response): boolean {
  return resposta.headers.get('x-middleware-next') === '1';
}

describe('updateSession: /admin e /api/admin só existem para o admin', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://supabase.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    cliente.getUser.mockReset();
    cliente.rpc.mockReset();
  });

  describe.each(METODOS)('%s em /api/admin/contas/x/bloqueio', (metodo) => {
    it('sem usuário reescreve para o caminho que não existe, sem perguntar ao banco', async () => {
      cliente.getUser.mockResolvedValue({ data: { user: null } });
      const resposta = await updateSession(
        requisicao('/api/admin/contas/x/bloqueio', metodo),
      );
      expect(reescritoPara(resposta)).toBe(INEXISTENTE);
      expect(cliente.rpc).not.toHaveBeenCalled();
    });

    it('com usuário não admin reescreve', async () => {
      cliente.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
      cliente.rpc.mockResolvedValue({ data: false, error: null });
      const resposta = await updateSession(
        requisicao('/api/admin/contas/x/bloqueio', metodo),
      );
      expect(cliente.rpc).toHaveBeenCalledWith('sou_admin_plataforma');
      expect(reescritoPara(resposta)).toBe(INEXISTENTE);
    });

    it('com admin a requisição segue', async () => {
      cliente.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
      cliente.rpc.mockResolvedValue({ data: true, error: null });
      const resposta = await updateSession(
        requisicao('/api/admin/contas/x/bloqueio', metodo),
      );
      expect(segue(resposta)).toBe(true);
      expect(reescritoPara(resposta)).toBeNull();
    });
  });

  it('GET em /admin: sem usuário e não admin reescrevem, admin segue', async () => {
    cliente.getUser.mockResolvedValue({ data: { user: null } });
    expect(reescritoPara(await updateSession(requisicao('/admin')))).toBe(INEXISTENTE);

    cliente.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    cliente.rpc.mockResolvedValue({ data: false, error: null });
    expect(reescritoPara(await updateSession(requisicao('/admin')))).toBe(INEXISTENTE);

    cliente.rpc.mockResolvedValue({ data: true, error: null });
    expect(segue(await updateSession(requisicao('/admin')))).toBe(true);
  });

  it('subcaminhos e barra final de /admin também valem', async () => {
    cliente.getUser.mockResolvedValue({ data: { user: null } });
    for (const caminho of ['/admin/', '/admin/contas', '/api/admin']) {
      expect(reescritoPara(await updateSession(requisicao(caminho))), caminho).toBe(INEXISTENTE);
    }
  });

  it('se a RPC falha, trata como não admin e reescreve', async () => {
    cliente.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    cliente.rpc.mockResolvedValue({ data: null, error: { message: 'timeout' } });
    expect(reescritoPara(await updateSession(requisicao('/admin')))).toBe(INEXISTENTE);

    cliente.rpc.mockRejectedValue(new Error('rede'));
    expect(reescritoPara(await updateSession(requisicao('/api/admin/x', 'POST')))).toBe(
      INEXISTENTE,
    );
  });

  it('só um true exato conta como admin', async () => {
    cliente.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    cliente.rpc.mockResolvedValue({ data: 'true', error: null });
    expect(reescritoPara(await updateSession(requisicao('/admin')))).toBe(INEXISTENTE);
  });

  it('caminhos fora de /admin e /api/admin não chamam a RPC', async () => {
    cliente.getUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    for (const caminho of ['/empresas', '/administrador', '/api/administracao', '/api/empresas']) {
      const resposta = await updateSession(requisicao(caminho));
      expect(segue(resposta), caminho).toBe(true);
    }
    expect(cliente.rpc).not.toHaveBeenCalled();
  });

  it('fora de /admin, sem usuário ainda vai para /login', async () => {
    cliente.getUser.mockResolvedValue({ data: { user: null } });
    const resposta = await updateSession(requisicao('/empresas'));
    expect(resposta.headers.get('location')).toContain('/login');
    expect(cliente.rpc).not.toHaveBeenCalled();
  });
});

describe('matcher do proxy', () => {
  it('cobre /admin e /api/admin/**', () => {
    const regex = new RegExp(`^${config.matcher[0]}$`);
    expect(regex.test('/admin')).toBe(true);
    expect(regex.test('/api/admin/contas/x/bloqueio')).toBe(true);
  });
});
