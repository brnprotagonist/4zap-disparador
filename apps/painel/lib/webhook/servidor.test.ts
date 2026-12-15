import { describe, expect, it, vi } from 'vitest';
import type { EnvioDoWebhook } from './processar';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/listas/servidor', () => ({ adicionarNaoAceitouContato: vi.fn() }));

const { criarDependenciasWebhook } = await import('./servidor');

const ENVIO: EnvioDoWebhook = {
  id: 'envio-1',
  contaId: 'conta-1',
  campanhaId: 'campanha-1',
  empresaId: null,
  telefoneE164: '+5511999998888',
  razaoSocial: 'Empresa',
  status: 'incerto',
  enviadoEm: null,
  idMensagemExterno: null,
};

function clienteQueGuardaUpdate() {
  const gravado: { valores?: Record<string, unknown>; filtros: Array<[string, unknown]> } = {
    filtros: [],
  };
  const consulta = {
    eq(coluna: string, valor: unknown) {
      gravado.filtros.push([coluna, valor]);
      return consulta;
    },
    in(coluna: string, valor: unknown) {
      gravado.filtros.push([coluna, valor]);
      return Promise.resolve({ error: null });
    },
  };
  const cliente = {
    from: () => ({
      update(valores: Record<string, unknown>) {
        gravado.valores = valores;
        return consulta;
      },
    }),
  };
  return { cliente: cliente as never, gravado };
}

describe('atualizarStatusEnvio do webhook', () => {
  it('grava id_mensagem_externo quando a reconciliação pelo telefone o trouxe', async () => {
    const { cliente, gravado } = clienteQueGuardaUpdate();
    await criarDependenciasWebhook(cliente).atualizarStatusEnvio(
      ENVIO,
      'entregue',
      null,
      null,
      'wamid.ABC',
    );
    expect(gravado.valores).toMatchObject({ status: 'entregue', id_mensagem_externo: 'wamid.ABC' });
    expect(gravado.filtros).toContainEqual(['conta_id', 'conta-1']);
  });

  it('sem id novo, não toca em id_mensagem_externo', async () => {
    const { cliente, gravado } = clienteQueGuardaUpdate();
    await criarDependenciasWebhook(cliente).atualizarStatusEnvio(
      ENVIO,
      'entregue',
      null,
      null,
      null,
    );
    expect(gravado.valores).not.toHaveProperty('id_mensagem_externo');
  });
});
