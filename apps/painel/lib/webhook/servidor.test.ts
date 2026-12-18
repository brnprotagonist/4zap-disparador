import { describe, expect, it, vi } from 'vitest';
import { processarEventoWebhook, type EnvioDoWebhook } from './processar';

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
function clienteComCandidatos(candidatos: Array<{ id: string; conta_id: string }>) {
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
      { id: 'envio-1', conta_id: 'conta-1' },
      { id: 'envio-de-outra-conta', conta_id: 'conta-2' },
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

  it('não grava o id quando a mesma Conta tem dois Envios candidatos sem id', async () => {
    const { cliente, gravado } = clienteComCandidatos([
      { id: 'envio-1', conta_id: 'conta-1' },
      { id: 'envio-0', conta_id: 'conta-1' },
    ]);
    await criarDependenciasWebhook(cliente).atualizarStatusEnvio(
      ENVIO,
      'entregue',
      null,
      null,
      'wamid.ABC',
    );
    expect(gravado.valores).not.toHaveProperty('id_mensagem_externo');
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
    const { cliente, gravado, consultas } = clienteComCandidatos([
      { id: 'envio-1', conta_id: 'conta-1' },
    ]);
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

interface LinhaFalsa {
  id: string;
  conta_id: string;
  telefone_e164: string;
  status: string;
  criado_em: string;
}

function linhaCompleta(linha: LinhaFalsa) {
  return {
    ...linha,
    campanha_id: 'campanha-1',
    empresa_id: null,
    razao_social: 'Empresa',
    enviado_em: null,
    id_mensagem_externo: null,
  };
}

/** Banco de mentira com a tabela envios: aplica eq/in, ordena por criado_em e respeita limit. */
function bancoDeEnvios(linhas: LinhaFalsa[], contas = 2) {
  const registrados: Array<Record<string, unknown>> = [];
  const atualizacoes: Array<Record<string, unknown>> = [];
  const cliente = {
    from(tabela: string) {
      if (tabela === 'contas') {
        return {
          select: () => ({
            limit: async () => ({
              data: Array.from({ length: contas }, (_, i) => ({ id: `conta-${i + 1}` })),
              error: null,
            }),
          }),
        };
      }
      if (tabela === 'eventos_webhook') {
        return {
          select: () => ({
            eq: () => ({
              limit: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
            }),
          }),
          insert: async (valores: Record<string, unknown>) => {
            registrados.push(valores);
            return { error: null };
          },
        };
      }
      const filtros: Array<(l: LinhaFalsa) => boolean> = [];
      let limite = Infinity;
      const consulta: Record<string, unknown> = {
        eq(c: string, v: unknown) {
          filtros.push((l) => (l as unknown as Record<string, unknown>)[c] === v);
          return consulta;
        },
        in(c: string, v: unknown[]) {
          filtros.push((l) => v.includes((l as unknown as Record<string, unknown>)[c]));
          return consulta;
        },
        order: () => consulta,
        limit(n: number) {
          limite = n;
          return consulta;
        },
        maybeSingle: async () => ({ data: resultado()[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) =>
          Promise.resolve({ data: resultado(), error: null }).then(ok),
      };
      const resultado = () =>
        linhas
          .filter((l) => filtros.every((f) => f(l)))
          .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
          .slice(0, limite)
          .map(linhaCompleta);
      return {
        select: () => consulta,
        update(valores: Record<string, unknown>) {
          atualizacoes.push(valores);
          return { eq: () => ({ eq: () => ({ in: async () => ({ error: null }) }) }) };
        },
      };
    },
  };
  return { cliente: cliente as never, registrados, atualizacoes };
}

const TELEFONE = '+5511999998888';

function envioFalso(id: string, conta: string, status: string, criado: string): LinhaFalsa {
  return { id, conta_id: conta, telefone_e164: TELEFONE, status, criado_em: criado };
}

describe('buscarEnvioPorTelefone do webhook: só vale com candidato único entre as Contas', () => {
  it('com dois Envios do mesmo telefone em Contas diferentes, não escolhe nenhum', async () => {
    const { cliente } = bancoDeEnvios([
      envioFalso('envio-a', 'conta-1', 'enviada', '2026-12-14T10:00:00Z'),
      envioFalso('envio-b', 'conta-2', 'enviada', '2026-12-14T11:00:00Z'),
    ]);
    expect(await criarDependenciasWebhook(cliente).buscarEnvioPorTelefone(TELEFONE)).toBeNull();
  });

  it('dois Envios da mesma Conta: vale o mais recente dela', async () => {
    const { cliente } = bancoDeEnvios([
      envioFalso('antigo', 'conta-1', 'lida', '2026-09-01T10:00:00Z'),
      envioFalso('recente', 'conta-1', 'entregue', '2026-12-14T11:00:00Z'),
    ]);
    const achado = await criarDependenciasWebhook(cliente).buscarEnvioPorTelefone(TELEFONE);
    expect(achado).toMatchObject({ id: 'recente', contaId: 'conta-1' });
  });

  it('a resposta com dois Envios da mesma Conta é salva no mais recente, que vira respondida', async () => {
    const { cliente, registrados, atualizacoes } = bancoDeEnvios(
      [
        envioFalso('antigo', 'conta-1', 'lida', '2026-09-01T10:00:00Z'),
        envioFalso('recente', 'conta-1', 'lida', '2026-12-14T11:00:00Z'),
      ],
      1,
    );
    const deps = { ...criarDependenciasWebhook(cliente) };
    const salvar = vi.fn(async () => {});
    const resumo = await processarEventoWebhook(
      {
        tipo: 'mensagemRecebida',
        nomeEvento: 'whatsapp.message.received',
        idMensagem: 'wamid.RESP2',
        de: TELEFONE,
        texto: 'oi',
      },
      {
        ...deps,
        salvarResposta: salvar,
        classificar: async () => ({
          rotulo: 'sair' as const,
          tokensEntrada: 1,
          tokensSaida: 1,
          custoUsd: 0,
        }),
      },
    );
    expect(resumo.respostaSalva).toBe(true);
    expect(salvar).toHaveBeenCalledWith(expect.objectContaining({ envioId: 'recente' }));
    expect(atualizacoes).toContainEqual(expect.objectContaining({ status: 'respondida' }));
    expect(registrados).toHaveLength(1);
  });

  it('com dois candidatos só entre os que não estão em conversa, também não escolhe', async () => {
    const { cliente } = bancoDeEnvios([
      envioFalso('envio-a', 'conta-1', 'falhou', '2026-12-14T10:00:00Z'),
      envioFalso('envio-b', 'conta-2', 'cancelada', '2026-12-14T11:00:00Z'),
    ]);
    expect(await criarDependenciasWebhook(cliente).buscarEnvioPorTelefone(TELEFONE)).toBeNull();
  });

  it('com um candidato só, continua como hoje', async () => {
    const { cliente } = bancoDeEnvios([
      envioFalso('envio-a', 'conta-1', 'enviada', '2026-12-14T10:00:00Z'),
      envioFalso('envio-b', 'conta-2', 'falhou', '2026-12-14T11:00:00Z'),
    ]);
    const achado = await criarDependenciasWebhook(cliente).buscarEnvioPorTelefone(TELEFONE);
    expect(achado).toMatchObject({ id: 'envio-a', contaId: 'conta-1' });
  });

  it('sem nenhum em conversa, um único Envio de qualquer status ainda serve de reserva', async () => {
    const { cliente } = bancoDeEnvios([
      envioFalso('envio-a', 'conta-1', 'falhou', '2026-12-14T10:00:00Z'),
    ]);
    const achado = await criarDependenciasWebhook(cliente).buscarEnvioPorTelefone(TELEFONE);
    expect(achado).toMatchObject({ id: 'envio-a' });
  });

  it('o evento de status com telefone ambíguo não muda nenhum Envio e é registrado', async () => {
    const { cliente, registrados, atualizacoes } = bancoDeEnvios([
      envioFalso('envio-a', 'conta-1', 'enviada', '2026-12-14T10:00:00Z'),
      envioFalso('envio-b', 'conta-2', 'enviada', '2026-12-14T11:00:00Z'),
    ]);
    const resumo = await processarEventoWebhook(
      {
        tipo: 'statusMensagem',
        nomeEvento: 'whatsapp.message.delivered',
        idMensagem: 'wamid.SEM-ENVIO',
        status: 'entregue',
        destino: TELEFONE,
      },
      criarDependenciasWebhook(cliente),
    );
    expect(resumo.ignorado).toBe(true);
    expect(atualizacoes).toEqual([]);
    expect(registrados).toHaveLength(1);
    expect(registrados[0]).toMatchObject({ conta_id: null, id_mensagem: 'wamid.SEM-ENVIO' });
  });

  it('a resposta com telefone ambíguo não vai para nenhuma Conta e é registrada com contaUnica', async () => {
    const { cliente, registrados } = bancoDeEnvios([
      envioFalso('envio-a', 'conta-1', 'enviada', '2026-12-14T10:00:00Z'),
      envioFalso('envio-b', 'conta-2', 'enviada', '2026-12-14T11:00:00Z'),
    ]);
    const resumo = await processarEventoWebhook(
      {
        tipo: 'mensagemRecebida',
        nomeEvento: 'whatsapp.message.received',
        idMensagem: 'wamid.RESP',
        de: TELEFONE,
        texto: 'oi',
      },
      criarDependenciasWebhook(cliente),
    );
    expect(resumo.ignorado).toBe(true);
    expect(resumo.respostaSalva).toBe(false);
    expect(registrados[0]).toMatchObject({ conta_id: null });
  });
});
