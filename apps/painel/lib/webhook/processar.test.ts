import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { lerEventosWebhookKapso, type EventoWebhook } from '@4zap/whatsapp';
import { atenderPedidoWebhook } from './processar-rota';
import {
  chaveDoEvento,
  podeMoverStatus,
  processarEventoWebhook,
  processarEventosWebhook,
  STATUS_EM_CONVERSA,
  statusBancoDe,
  statusDeOndePodeMover,
  type DependenciasWebhook,
  type EnvioDoWebhook,
  type RespostaDoWebhook,
} from './processar';
import falhou131026 from './test/fixtures/webhook-falhou-131026.json' with { type: 'json' };
import falhou131048 from './test/fixtures/webhook-falhou-131048.json' with { type: 'json' };
import falhou131049 from './test/fixtures/webhook-falhou-131049.json' with { type: 'json' };
import falhou131050 from './test/fixtures/webhook-falhou-131050.json' with { type: 'json' };
import entregue from './test/fixtures/webhook-entregue.json' with { type: 'json' };
import recebido from './test/fixtures/webhook-recebido.json' with { type: 'json' };

const SEGREDO = 'segredo-do-webhook-de-teste';

function ler(corpo: unknown, nomeEvento?: string): EventoWebhook {
  const corpoBruto = JSON.stringify(corpo);
  const assinatura = createHmac('sha256', SEGREDO).update(corpoBruto).digest('hex');
  const [evento] = lerEventosWebhookKapso({
    corpoBruto,
    assinatura,
    segredo: SEGREDO,
    ...(nomeEvento !== undefined ? { nomeEvento } : {}),
  });
  if (!evento) throw new Error('evento não convertido');
  return evento;
}

interface Mundo {
  deps: DependenciasWebhook;
  eventosRegistrados: Set<string>;
  envios: Map<string, EnvioDoWebhook>;
  respostas: RespostaDoWebhook[];
  naoAceitou: Array<{ contaId: string; telefone: string }>;
  removidos: Array<{ contaId: string; telefone: string }>;
  pausas: Array<{ contaId: string; campanhaId: string; codigo: number; aviso: string }>;
  status: Array<{ envioId: string; novo: string; enviadoEm: string | null }>;
  idsGravados: Array<{ envioId: string; idMensagemExterno: string | null }>;
}

function envio(parcial: Partial<EnvioDoWebhook> = {}): EnvioDoWebhook {
  return {
    id: 'envio-1',
    contaId: 'conta-1',
    campanhaId: 'campanha-1',
    empresaId: 'empresa-1',
    telefoneE164: '+5511999998888',
    razaoSocial: 'Empresa Exemplo',
    status: 'enviada',
    enviadoEm: '2026-12-14T11:00:00.000Z',
    idMensagemExterno: 'wamid.456',
    ...parcial,
  };
}

function criarMundo(inicial: EnvioDoWebhook = envio()): Mundo {
  const mundo: Mundo = {
    eventosRegistrados: new Set<string>(),
    envios: new Map([[inicial.id, { ...inicial }]]),
    respostas: [],
    naoAceitou: [],
    removidos: [],
    pausas: [],
    status: [],
    idsGravados: [],
    deps: {
      eventoConcluido: vi.fn(async (chaveEvento: string) =>
        mundo.eventosRegistrados.has(chaveEvento),
      ),
      registrarEvento: vi.fn(async ({ chaveEvento }: { chaveEvento: string }) => {
        mundo.eventosRegistrados.add(chaveEvento);
      }),
      buscarEnvioPorMensagem: vi.fn(async (idMensagem: string) =>
        idMensagem === 'wamid.456' || idMensagem.startsWith('wamid.')
          ? (mundo.envios.get('envio-1') ?? null)
          : null,
      ),
      buscarEnvioPorTelefone: vi.fn(async (telefone: string) =>
        telefone === '+5511999998888' ? (mundo.envios.get('envio-1') ?? null) : null,
      ),
      contaUnica: vi.fn(async () => 'conta-1'),
      atualizarStatusEnvio: vi.fn(
        async (env, novoStatus, _ultimoErro, enviadoEm, idMensagemExterno) => {
          void _ultimoErro;
          mundo.status.push({ envioId: env.id, novo: novoStatus, enviadoEm });
          mundo.idsGravados.push({ envioId: env.id, idMensagemExterno });
          const guardado = mundo.envios.get(env.id);
          // Mesmo filtro do UPDATE no banco (servidor.ts).
          if (!guardado || !statusDeOndePodeMover(novoStatus).includes(guardado.status)) return;
          guardado.status = novoStatus;
          if (enviadoEm !== null) guardado.enviadoEm = enviadoEm;
        },
      ),
      adicionarNaoAceitou: vi.fn(async (contaId: string, telefone: string) => {
        mundo.naoAceitou.push({ contaId, telefone });
      }),
      removerNumeroDasListas: vi.fn(async (contaId: string, telefone: string) => {
        mundo.removidos.push({ contaId, telefone });
      }),
      pausarCampanha: vi.fn(
        async (contaId: string, campanhaId: string, codigo: number, aviso: string) => {
          mundo.pausas.push({ contaId, campanhaId, codigo, aviso });
        },
      ),
      salvarResposta: vi.fn(async (resposta: RespostaDoWebhook) => {
        mundo.respostas.push(resposta);
      }),
      classificar: vi.fn(async () => ({
        rotulo: 'sair' as const,
        tokensEntrada: 150,
        tokensSaida: 12,
        custoUsd: 0.00003,
      })),
    },
  };
  return mundo;
}

describe('podeMoverStatus', () => {
  it('só anda para a frente e falhou é terminal', () => {
    expect(podeMoverStatus('enviada', 'entregue')).toBe(true);
    expect(podeMoverStatus('entregue', 'lida')).toBe(true);
    expect(podeMoverStatus('lida', 'respondida')).toBe(true);
    expect(podeMoverStatus('entregue', 'enviada')).toBe(false);
    expect(podeMoverStatus('lida', 'entregue')).toBe(false);
    expect(podeMoverStatus('falhou', 'entregue')).toBe(false);
    expect(podeMoverStatus('cancelada', 'enviada')).toBe(false);
    expect(podeMoverStatus('respondida', 'falhou')).toBe(false);
    expect(podeMoverStatus('enviada', 'falhou')).toBe(true);
    expect(statusBancoDe('lido')).toBe('lida');
    expect(statusBancoDe('naoEnviado')).toBe('falhou');
    expect(statusDeOndePodeMover('lida')).toEqual([
      'na_fila',
      'enviando',
      'incerto',
      'enviada',
      'entregue',
    ]);
    expect(statusDeOndePodeMover('falhou')).not.toContain('respondida');
  });
});

describe('envio incerto (falha ambígua depois do POST)', () => {
  const agora = new Date('2026-12-14T12:00:00.000Z');

  function mundoIncerto(): Mundo {
    const mundo = criarMundo(
      envio({ status: 'incerto', enviadoEm: null, idMensagemExterno: null }),
    );
    // O envio incerto não tem id externo: o casamento vem pelo telefone.
    vi.mocked(mundo.deps.buscarEnvioPorMensagem).mockResolvedValue(null);
    return mundo;
  }

  it('a busca por telefone considera o envio incerto como em conversa', () => {
    expect(STATUS_EM_CONVERSA).toContain('incerto');
  });

  it('delivered para envio incerto vira entregue e preenche enviado_em', async () => {
    const mundo = mundoIncerto();
    const resumo = await processarEventoWebhook(ler(entregue), mundo.deps, agora);
    expect(resumo.statusAtualizado).toBe('entregue');
    expect(mundo.deps.buscarEnvioPorTelefone).toHaveBeenCalledWith('+5511999998888');
    expect(mundo.envios.get('envio-1')).toMatchObject({
      status: 'entregue',
      enviadoEm: '2026-12-14T12:00:00.000Z',
    });
  });

  it('failed para envio incerto vira falhou sem enviado_em', async () => {
    const mundo = mundoIncerto();
    const falhou: EventoWebhook = {
      tipo: 'statusMensagem',
      nomeEvento: 'whatsapp.message.failed',
      idMensagem: 'wamid.789',
      status: 'falhou',
      destino: '5511999998888',
    };
    const resumo = await processarEventoWebhook(falhou, mundo.deps, agora);
    expect(resumo.statusAtualizado).toBe('falhou');
    expect(mundo.envios.get('envio-1')).toMatchObject({ status: 'falhou', enviadoEm: null });
  });

  it('a reconciliação pelo telefone grava o id da mensagem do evento', async () => {
    const mundo = mundoIncerto();
    const evento = ler(entregue);
    if (evento.tipo !== 'statusMensagem') throw new Error('fixture inesperada');
    expect(evento.idMensagem).not.toBe('');
    await processarEventoWebhook(evento, mundo.deps, agora);
    expect(mundo.idsGravados).toEqual([
      { envioId: 'envio-1', idMensagemExterno: evento.idMensagem },
    ]);
  });

  it('envio que já tem id externo não o recebe de novo', async () => {
    const mundo = criarMundo();
    await processarEventoWebhook(ler(entregue), mundo.deps, agora);
    expect(mundo.idsGravados).toEqual([{ envioId: 'envio-1', idMensagemExterno: null }]);
  });

  it('envio que já tem enviado_em não tem o instante sobrescrito', async () => {
    const mundo = criarMundo();
    await processarEventoWebhook(ler(entregue), mundo.deps, agora);
    expect(mundo.status).toEqual([{ envioId: 'envio-1', novo: 'entregue', enviadoEm: null }]);
    expect(mundo.envios.get('envio-1')?.enviadoEm).toBe('2026-12-14T11:00:00.000Z');
  });
});

describe('processarEventoWebhook com eventos gravados', () => {
  it('entregue avança o status uma vez; a repetição é duplicada sem efeito', async () => {
    const mundo = criarMundo();
    const evento = ler(entregue);

    const primeiro = await processarEventoWebhook(evento, mundo.deps);
    expect(primeiro.statusAtualizado).toBe('entregue');
    expect(mundo.envios.get('envio-1')?.status).toBe('entregue');

    const segundo = await processarEventoWebhook(evento, mundo.deps);
    expect(segundo.duplicado).toBe(true);
    expect(mundo.status).toHaveLength(1);
    expect(chaveDoEvento(evento)).toBe('status:wamid.456:entregue');
  });

  it('status atrasado não volta: entregue depois de lida é ignorado no avanço', async () => {
    const mundo = criarMundo(envio({ status: 'lida' }));
    const resumo = await processarEventoWebhook(ler(entregue), mundo.deps);
    expect(resumo.statusAtualizado).toBeNull();
    expect(mundo.envios.get('envio-1')?.status).toBe('lida');
  });

  it('erro 131050 põe o contato em "não aceitou contato" e marca falhou', async () => {
    const mundo = criarMundo();
    const resumo = await processarEventoWebhook(
      ler(falhou131050, 'whatsapp.message.failed'),
      mundo.deps,
    );
    expect(resumo.codigoErroAplicado).toBe(131050);
    expect(resumo.entrouNaoAceitou).toBe(true);
    expect(mundo.naoAceitou).toEqual([{ contaId: 'conta-1', telefone: '+5511999998888' }]);
    expect(mundo.envios.get('envio-1')?.status).toBe('falhou');
    // Repetição do mesmo evento: nenhum efeito de novo.
    const repetido = await processarEventoWebhook(
      ler(falhou131050, 'whatsapp.message.failed'),
      mundo.deps,
    );
    expect(repetido.duplicado).toBe(true);
    expect(mundo.naoAceitou).toHaveLength(1);
  });

  it('erro 131026 tira o número da lista', async () => {
    const mundo = criarMundo();
    const resumo = await processarEventoWebhook(
      ler(falhou131026, 'whatsapp.message.failed'),
      mundo.deps,
    );
    expect(resumo.numeroSaiuDaLista).toBe(true);
    expect(mundo.removidos).toEqual([{ contaId: 'conta-1', telefone: '+5511999998888' }]);
    expect(mundo.naoAceitou).toHaveLength(0);
  });

  it.each([
    [falhou131048, 131048],
    [falhou131049, 131049],
  ])('erro %i pausa a campanha com aviso', async (corpo, codigo) => {
    const mundo = criarMundo();
    const resumo = await processarEventoWebhook(ler(corpo, 'whatsapp.message.failed'), mundo.deps);
    expect(resumo.campanhaPausada).toBe(true);
    expect(resumo.codigoErroAplicado).toBe(codigo);
    expect(mundo.pausas).toHaveLength(1);
    expect(mundo.pausas[0]?.codigo).toBe(codigo);
    expect(mundo.pausas[0]?.aviso).toMatch(/pausa/i);
  });

  it('resposta "sair" salva a Resposta, marca respondida e põe em "não aceitou contato" sem responder', async () => {
    const mundo = criarMundo(envio({ status: 'lida' }));
    const resumo = await processarEventoWebhook(
      ler(recebido, 'whatsapp.message.received'),
      mundo.deps,
    );
    expect(resumo.respostaSalva).toBe(true);
    expect(resumo.statusAtualizado).toBe('respondida');
    expect(resumo.entrouNaoAceitou).toBe(true);
    expect(mundo.respostas).toHaveLength(1);
    expect(mundo.respostas[0]).toMatchObject({
      contaId: 'conta-1',
      campanhaId: 'campanha-1',
      texto: 'sair',
      classificacao: 'sair',
      telefoneE164: '+5511999998888',
    });
    expect(mundo.naoAceitou).toEqual([{ contaId: 'conta-1', telefone: '+5511999998888' }]);
  });

  it('resposta comum ("outro") não entra em "não aceitou contato"', async () => {
    const mundo = criarMundo(envio({ status: 'entregue' }));
    mundo.deps.classificar = vi.fn(async () => ({
      rotulo: 'outro' as const,
      tokensEntrada: 10,
      tokensSaida: 5,
      custoUsd: 0.00001,
    }));
    const resumo = await processarEventoWebhook(
      ler(recebido, 'whatsapp.message.received'),
      mundo.deps,
    );
    expect(resumo.respostaSalva).toBe(true);
    expect(resumo.entrouNaoAceitou).toBe(false);
    expect(mundo.naoAceitou).toHaveLength(0);
    expect(mundo.respostas[0]?.classificacao).toBe('outro');
  });

  it('falha da IA não derruba o webhook: a Resposta fica sem rótulo', async () => {
    const mundo = criarMundo();
    mundo.deps.classificar = vi.fn(async () => {
      throw new Error('IA fora do ar');
    });
    const resumo = await processarEventoWebhook(
      ler(recebido, 'whatsapp.message.received'),
      mundo.deps,
    );
    expect(resumo.respostaSalva).toBe(true);
    expect(mundo.respostas[0]?.classificacao).toBeNull();
    expect(mundo.naoAceitou).toHaveLength(0);
  });
});

/** Faz a dependência lançar só na primeira chamada, como uma falha transitória. */
function falharUmaVez<A extends unknown[]>(
  original: (...args: A) => Promise<void>,
): (...args: A) => Promise<void> {
  let falhou = false;
  return vi.fn(async (...args: A) => {
    if (!falhou) {
      falhou = true;
      throw new Error('Supabase fora do ar');
    }
    await original(...args);
  });
}

describe('reentrega depois de falha de efeito', () => {
  it('131050: adicionarNaoAceitou falha na 1ª entrega e a 2ª põe o contato na lista', async () => {
    const mundo = criarMundo();
    mundo.deps.adicionarNaoAceitou = falharUmaVez(mundo.deps.adicionarNaoAceitou);
    const evento = ler(falhou131050);

    await expect(processarEventoWebhook(evento, mundo.deps)).rejects.toThrow(/fora do ar/);
    expect(mundo.eventosRegistrados.size).toBe(0);

    const segunda = await processarEventoWebhook(evento, mundo.deps);
    expect(segunda.duplicado).toBe(false);
    expect(segunda.entrouNaoAceitou).toBe(true);
    expect(mundo.naoAceitou).toEqual([{ contaId: 'conta-1', telefone: '+5511999998888' }]);
    expect(mundo.envios.get('envio-1')?.status).toBe('falhou');
    expect(mundo.status).toHaveLength(1);
  });

  it('mensagem recebida: adicionarNaoAceitou falha na 1ª entrega e a 2ª põe o contato na lista', async () => {
    const mundo = criarMundo(envio({ status: 'lida' }));
    mundo.deps.adicionarNaoAceitou = falharUmaVez(mundo.deps.adicionarNaoAceitou);
    const evento = ler(recebido);

    await expect(processarEventoWebhook(evento, mundo.deps)).rejects.toThrow(/fora do ar/);
    const segunda = await processarEventoWebhook(evento, mundo.deps);
    expect(segunda.duplicado).toBe(false);
    expect(mundo.naoAceitou).toEqual([{ contaId: 'conta-1', telefone: '+5511999998888' }]);
  });

  it('salvarResposta falha na 1ª entrega e a 2ª grava a Resposta e põe o contato na lista', async () => {
    const mundo = criarMundo(envio({ status: 'lida' }));
    mundo.deps.salvarResposta = falharUmaVez(mundo.deps.salvarResposta);
    const evento = ler(recebido);

    await expect(processarEventoWebhook(evento, mundo.deps)).rejects.toThrow(/fora do ar/);
    expect(mundo.respostas).toHaveLength(0);

    const segunda = await processarEventoWebhook(evento, mundo.deps);
    expect(segunda.duplicado).toBe(false);
    expect(segunda.respostaSalva).toBe(true);
    expect(mundo.respostas).toHaveLength(1);
    expect(mundo.respostas[0]).toMatchObject({ texto: 'sair', classificacao: 'sair' });
    expect(mundo.naoAceitou).toEqual([{ contaId: 'conta-1', telefone: '+5511999998888' }]);
    expect(mundo.envios.get('envio-1')?.status).toBe('respondida');
  });

  it('evento já concluído continua duplicado e sem nenhum efeito', async () => {
    const mundo = criarMundo(envio({ status: 'lida' }));
    const evento = ler(recebido);
    await processarEventoWebhook(evento, mundo.deps);
    const efeitos = {
      respostas: mundo.respostas.length,
      naoAceitou: mundo.naoAceitou.length,
      status: mundo.status.length,
    };

    const repetido = await processarEventoWebhook(evento, mundo.deps);
    expect(repetido.duplicado).toBe(true);
    expect(repetido.respostaSalva).toBe(false);
    expect({
      respostas: mundo.respostas.length,
      naoAceitou: mundo.naoAceitou.length,
      status: mundo.status.length,
    }).toEqual(efeitos);
  });

  it('a IA não é chamada em evento duplicado', async () => {
    const mundo = criarMundo(envio({ status: 'lida' }));
    const evento = ler(recebido);
    await processarEventoWebhook(evento, mundo.deps);
    expect(mundo.deps.classificar).toHaveBeenCalledTimes(1);

    const repetido = await processarEventoWebhook(evento, mundo.deps);
    expect(repetido.duplicado).toBe(true);
    expect(mundo.deps.classificar).toHaveBeenCalledTimes(1);
  });
});

describe('deduplicação pelo corpo assinado', () => {
  function entregar(mundo: Mundo, corpo: unknown, nomeEvento: string) {
    const corpoBruto = JSON.stringify(corpo);
    return atenderPedidoWebhook({
      corpoBruto,
      assinatura: createHmac('sha256', SEGREDO).update(corpoBruto).digest('hex'),
      nomeEvento,
      segredo: SEGREDO,
      processar: (eventos) => processarEventosWebhook(eventos, mundo.deps),
    });
  }

  it.each(['whatsapp.message.received', 'whatsapp.message.sent'])(
    'o mesmo corpo com o cabeçalho trocado para %s continua duplicado',
    async (outroCabecalho) => {
      const mundo = criarMundo();
      const primeira = await entregar(mundo, falhou131048, 'whatsapp.message.failed');
      expect(primeira.corpo).toMatchObject({ processados: 1, duplicados: 0 });
      expect(mundo.pausas).toHaveLength(1);

      const trocada = await entregar(mundo, falhou131048, outroCabecalho);
      expect(trocada.corpo).toMatchObject({ processados: 0, duplicados: 1 });
      expect(mundo.pausas).toHaveLength(1);
      expect(mundo.respostas).toHaveLength(0);
    },
  );

  it('mensagem recebida trocada para cabeçalho de status continua sendo a mesma mensagem', async () => {
    const mundo = criarMundo(envio({ status: 'lida' }));
    await entregar(mundo, recebido, 'whatsapp.message.received');
    const trocada = await entregar(mundo, recebido, 'whatsapp.message.delivered');
    expect(trocada.corpo).toMatchObject({ processados: 0, duplicados: 1 });
    expect(mundo.respostas).toHaveLength(1);
    expect(mundo.deps.classificar).toHaveBeenCalledTimes(1);
  });
});
