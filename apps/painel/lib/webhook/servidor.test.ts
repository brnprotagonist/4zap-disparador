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

// Cliente que também responde a contagem de candidatos (select ... limit).
function clienteComCandidatos(candidatos: Array<{ id: string }>) {
  const base = clienteQueGuardaUpdate();
  const consultas: Array<Array<[string, unknown]>> = [];
  const original = (base.cliente as unknown as { from: () => Record<string, unknown> }).from;
  const cliente = {
    from: () => ({
      ...original(),
      select() {
        const filtros: Array<[string, unknown]> = [];
        consultas.push(filtros);
        const consulta = {
          eq(c: string, v: unknown) {
            filtros.push([c, v]);
            return consulta;
          },
          in(c: string, v: unknown) {
            filtros.push([c, v]);
            return consulta;
          },
          is(c: string, v: unknown) {
            filtros.push([c, v]);
            return consulta;
          },
          limit: () => Promise.resolve({ data: candidatos, error: null }),
        };
        return consulta;
      },
    }),
  };
  return { cliente: cliente as never, gravado: base.gravado, consultas };
}

describe('atualizarStatusEnvio do webhook', () => {
  it('não grava o id quando duas Contas têm Envio candidato para o mesmo telefone', async () => {
    const { cliente, gravado, consultas } = clienteComCandidatos([
      { id: 'envio-1' },
      { id: 'envio-de-outra-conta' },
    ]);
    await criarDependenciasWebhook(cliente).atualizarStatusEnvio(
      ENVIO,
      'entregue',
      null,
      null,
      'wamid.ABC',
    );
    expect(gravado.valores).toMatchObject({ status: 'entregue' });
    expect(gravado.valores).not.toHaveProperty('id_mensagem_externo');
    expect(gravado.filtros).toContainEqual(['conta_id', 'conta-1']);
    expect(consultas[0]).toContainEqual(['telefone_e164', '+5511999998888']);
    expect(consultas[0]).toContainEqual(['id_mensagem_externo', null]);
  });

  it('não grava o id quando nenhum candidato casa com o Envio escolhido', async () => {
    const { cliente, gravado } = clienteComCandidatos([]);
    await criarDependenciasWebhook(cliente).atualizarStatusEnvio(
      ENVIO,
      'entregue',
      null,
      null,
      'wamid.ABC',
    );
    expect(gravado.valores).not.toHaveProperty('id_mensagem_externo');
  });

  it('grava id_mensagem_externo quando só há um candidato', async () => {
    const { cliente, gravado, consultas } = clienteComCandidatos([{ id: 'envio-1' }]);
    await criarDependenciasWebhook(cliente).atualizarStatusEnvio(
      ENVIO,
      'entregue',
      null,
      null,
      'wamid.ABC',
    );
    expect(consultas).toHaveLength(1);
    expect(consultas[0]).toContainEqual(['status', ['enviando', 'enviada', 'incerto']]);
    expect(gravado.valores).toMatchObject({ status: 'entregue', id_mensagem_externo: 'wamid.ABC' });
    expect(gravado.filtros).toContainEqual(['conta_id', 'conta-1']);
    expect(gravado.filtros).toContainEqual(['id', 'envio-1']);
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
