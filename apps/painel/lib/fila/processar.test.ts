import { describe, expect, it, vi } from 'vitest';
import { CanalKapso, LojaIdempotenciaMemoria, type FuncaoFetch } from '@4zap/whatsapp';
import type { RegistroEnvio } from '@4zap/whatsapp';
import {
  processarLote,
  MAX_TENTATIVAS_FILA,
  type DependenciasProcessamento,
  type EnvioDaFila,
} from './processar';

const NUMERO_TESTE = '+5511999990000';

const RESPOSTA_OK = {
  messaging_product: 'whatsapp',
  messages: [{ id: 'wamid.TESTE1', messaging_product: 'whatsapp' }],
  contacts: [{ wa_id: '5511999990000' }],
};

function envio(parcial: Partial<EnvioDaFila> = {}): EnvioDaFila {
  return {
    id: 'envio-1',
    contaId: 'conta-1',
    campanhaId: 'campanha-1',
    campanhaStatus: 'ativa',
    telefoneE164: NUMERO_TESTE,
    chaveIdempotencia: 'campanha-1:empresa-1',
    tentativas: 1,
    nomeModelo: 'promocoes_outubro',
    imagemUrlModelo: 'https://exemplo.com/foto.jpg',
    ...parcial,
  };
}

function respostaJson(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

interface CanalDeTeste {
  canal: CanalKapso;
  chamadasFetch: Array<{ url: string; init?: RequestInit | undefined }>;
}

/** Canal sandbox cujo fetch registra cada POST (a Kapso "recebeu") e responde com `responder`. */
function criarCanal(
  loja: LojaIdempotenciaMemoria,
  responder: () => Promise<Response> = async () => respostaJson(RESPOSTA_OK),
): CanalDeTeste {
  const chamadasFetch: CanalDeTeste['chamadasFetch'] = [];
  const buscar = vi.fn<FuncaoFetch>(async (url, init) => {
    chamadasFetch.push({ url, init });
    return responder();
  });
  const canal = new CanalKapso({
    chaveApi: 'chave-de-teste',
    idNumeroTelefone: 'telefone-de-teste',
    idContaWhatsApp: 'waba-de-teste',
    modo: 'sandbox',
    numerosTeste: ['5511999990000'],
    lojaIdempotencia: loja,
    buscar,
  });
  return { canal, chamadasFetch };
}

function dependencias(canal: CanalKapso): DependenciasProcessamento {
  return {
    canal,
    aoMarcarEnviada: vi.fn(async () => {}),
    aoMarcarFalha: vi.fn(async () => {}),
    aoReagendar: vi.fn(async () => {}),
    aoMarcarIncerto: vi.fn(async () => {}),
    aoCancelar: vi.fn(async () => {}),
    aoPausarCampanha: vi.fn(async () => {}),
    aoAdicionarNaoAceitou: vi.fn(async () => {}),
    aoRemoverNumeroDasListas: vi.fn(async () => {}),
    aoMarcarModeloDesconhecido: vi.fn(async () => {}),
  };
}

/**
 * Fila em memória com a semântica do claim real: só `na_fila` é
 * reivindicada, vira `enviando` e ganha uma tentativa.
 */
function filaEmMemoria(inicial: EnvioDaFila) {
  const linha = { envio: { ...inicial, tentativas: 0 }, status: 'na_fila' };
  return {
    linha,
    reivindicar(): EnvioDaFila[] {
      if (linha.status !== 'na_fila') return [];
      linha.status = 'enviando';
      linha.envio = { ...linha.envio, tentativas: linha.envio.tentativas + 1 };
      return [linha.envio];
    },
    dependencias(canal: CanalKapso): DependenciasProcessamento {
      const deps = dependencias(canal);
      deps.aoMarcarEnviada = vi.fn(async () => {
        linha.status = 'enviada';
      });
      deps.aoMarcarFalha = vi.fn(async () => {
        linha.status = 'falhou';
      });
      deps.aoReagendar = vi.fn(async () => {
        linha.status = 'na_fila';
      });
      deps.aoMarcarIncerto = vi.fn(async () => {
        linha.status = 'incerto';
      });
      return deps;
    },
  };
}

describe('processarLote', () => {
  it('com a legenda do sandbox, envia foto e legenda livres, sem template', async () => {
    const loja = new LojaIdempotenciaMemoria();
    const { canal, chamadasFetch } = criarCanal(loja);
    const deps = dependencias(canal);

    const resumo = await processarLote(
      [envio({ legendaModelo: 'Olá! Promoção da semana.' })],
      deps,
    );

    expect(resumo.enviadas).toBe(1);
    const corpo = JSON.parse(String(chamadasFetch[0]?.init?.body)) as Record<string, unknown>;
    expect(corpo.type).toBe('image');
    expect(corpo.image).toEqual({
      link: 'https://exemplo.com/foto.jpg',
      caption: 'Olá! Promoção da semana.',
    });
  });

  it('com a legenda do sandbox e sem foto, envia só o texto', async () => {
    const loja = new LojaIdempotenciaMemoria();
    const { canal, chamadasFetch } = criarCanal(loja);

    await processarLote(
      [envio({ imagemUrlModelo: null, legendaModelo: 'Só texto.' })],
      dependencias(canal),
    );

    const corpo = JSON.parse(String(chamadasFetch[0]?.init?.body)) as Record<string, unknown>;
    expect(corpo.type).toBe('text');
    expect(corpo.text).toEqual({ body: 'Só texto.' });
  });

  it('envia a mensagem do modelo e marca a linha como enviada', async () => {
    const loja = new LojaIdempotenciaMemoria();
    const { canal, chamadasFetch } = criarCanal(loja);
    const deps = dependencias(canal);

    const resumo = await processarLote([envio()], deps);

    expect(resumo.enviadas).toBe(1);
    expect(chamadasFetch).toHaveLength(1);
    expect(deps.aoMarcarEnviada).toHaveBeenCalledWith('envio-1', 'wamid.TESTE1');
    const registro: RegistroEnvio | undefined = await loja.obter('campanha-1:empresa-1');
    expect(registro?.idMensagem).toBe('wamid.TESTE1');
  });

  it('fetch que lança depois do aceite: linha fica incerto e não há 2º POST', async () => {
    const { canal, chamadasFetch } = criarCanal(new LojaIdempotenciaMemoria(), async () => {
      throw new TypeError('fetch failed: connection reset');
    });
    const fila = filaEmMemoria(envio());
    const deps = fila.dependencias(canal);

    for (let rodada = 0; rodada < MAX_TENTATIVAS_FILA + 1; rodada += 1) {
      await processarLote(fila.reivindicar(), deps);
    }

    expect(chamadasFetch).toHaveLength(1);
    expect(fila.linha.status).toBe('incerto');
    expect(deps.aoReagendar).not.toHaveBeenCalled();
  });

  it('5xx depois do POST também fica incerto, sem nova tentativa', async () => {
    const { canal, chamadasFetch } = criarCanal(new LojaIdempotenciaMemoria(), async () =>
      respostaJson({ error: { message: 'upstream', code: 2 } }, 503),
    );
    const fila = filaEmMemoria(envio());
    const deps = fila.dependencias(canal);

    await processarLote(fila.reivindicar(), deps);
    await processarLote(fila.reivindicar(), deps);

    expect(chamadasFetch).toHaveLength(1);
    expect(fila.linha.status).toBe('incerto');
  });

  it(`rejeição explícita da API volta para a fila até o teto de ${MAX_TENTATIVAS_FILA}`, async () => {
    const { canal, chamadasFetch } = criarCanal(new LojaIdempotenciaMemoria(), async () =>
      respostaJson({ error: { message: 'Invalid parameter', code: 100 } }, 400),
    );
    const fila = filaEmMemoria(envio());
    const deps = fila.dependencias(canal);

    for (let rodada = 0; rodada < MAX_TENTATIVAS_FILA + 1; rodada += 1) {
      await processarLote(fila.reivindicar(), deps);
    }

    expect(chamadasFetch).toHaveLength(MAX_TENTATIVAS_FILA);
    expect(deps.aoReagendar).toHaveBeenCalledTimes(MAX_TENTATIVAS_FILA - 1);
    expect(fila.linha.status).toBe('falhou');
  });

  it('trava do sandbox (nada saiu) volta para a fila até o teto', async () => {
    const { canal, chamadasFetch } = criarCanal(new LojaIdempotenciaMemoria());
    const deps = dependencias(canal);

    const primeira = await processarLote([envio({ telefoneE164: '+5511888880000' })], deps);
    expect(primeira.reagendadas).toBe(1);

    const ultima = await processarLote(
      [envio({ telefoneE164: '+5511888880000', tentativas: MAX_TENTATIVAS_FILA })],
      deps,
    );
    expect(ultima.falharam).toBe(1);
    expect(chamadasFetch).toHaveLength(0);
  });

  it.each([131048, 131049])('erro %i no POST pausa a campanha e não reagenda', async (codigo) => {
    const { canal } = criarCanal(new LojaIdempotenciaMemoria(), async () =>
      respostaJson({ error: { message: 'limite', code: codigo } }, 400),
    );
    const deps = dependencias(canal);

    const resumo = await processarLote([envio()], deps);

    expect(deps.aoPausarCampanha).toHaveBeenCalledWith(
      'conta-1',
      'campanha-1',
      codigo,
      expect.stringMatching(/Pausar a campanha/),
    );
    expect(deps.aoMarcarFalha).toHaveBeenCalledOnce();
    expect(deps.aoReagendar).not.toHaveBeenCalled();
    expect(resumo.falharam).toBe(1);
  });

  it('erro 131050 no POST põe o telefone em "não aceitou contato" e não reagenda', async () => {
    const { canal } = criarCanal(new LojaIdempotenciaMemoria(), async () =>
      respostaJson({ error: { message: 'opt-out', code: 131050 } }, 400),
    );
    const deps = dependencias(canal);

    await processarLote([envio()], deps);

    expect(deps.aoAdicionarNaoAceitou).toHaveBeenCalledWith(
      'conta-1',
      NUMERO_TESTE,
      expect.stringContaining('131050'),
    );
    expect(deps.aoPausarCampanha).not.toHaveBeenCalled();
    expect(deps.aoReagendar).not.toHaveBeenCalled();
  });

  it('erro 131026 no POST tira o número das listas e não reagenda', async () => {
    const { canal } = criarCanal(new LojaIdempotenciaMemoria(), async () =>
      respostaJson({ error: { message: 'undeliverable', code: 131026 } }, 400),
    );
    const deps = dependencias(canal);

    await processarLote([envio()], deps);

    expect(deps.aoRemoverNumeroDasListas).toHaveBeenCalledWith('conta-1', NUMERO_TESTE);
    expect(deps.aoReagendar).not.toHaveBeenCalled();
    expect(deps.aoMarcarFalha).toHaveBeenCalledOnce();
  });

  it.each([132015, 132016])(
    'erro %i (Modelo pausado ou desativado) marca o Modelo desconhecido e reagenda gastando a tentativa',
    async (codigo) => {
      const { canal } = criarCanal(new LojaIdempotenciaMemoria(), async () =>
        respostaJson({ error: { message: 'Template is paused', code: codigo } }, 400),
      );
      const deps = dependencias(canal);

      const resumo = await processarLote([envio({ tentativas: 2 })], deps);

      expect(deps.aoMarcarModeloDesconhecido).toHaveBeenCalledWith('conta-1', 'campanha-1');
      expect(deps.aoReagendar).toHaveBeenCalledWith(
        'envio-1',
        expect.stringContaining(String(codigo)),
      );
      expect(deps.aoMarcarFalha).not.toHaveBeenCalled();
      expect(deps.aoMarcarIncerto).not.toHaveBeenCalled();
      expect(deps.aoPausarCampanha).not.toHaveBeenCalled();
      expect(resumo.falharam).toBe(0);
      expect(resumo.reagendadas).toBe(1);
    },
  );

  it.each([132015, 132016])(
    'erro %i no teto de tentativas vira falhou, com o erro, e nunca incerto',
    async (codigo) => {
      const { canal } = criarCanal(new LojaIdempotenciaMemoria(), async () =>
        respostaJson({ error: { message: 'Template is disabled', code: codigo } }, 400),
      );
      const deps = dependencias(canal);

      const resumo = await processarLote([envio({ tentativas: MAX_TENTATIVAS_FILA })], deps);

      expect(deps.aoMarcarFalha).toHaveBeenCalledWith(
        'envio-1',
        expect.stringContaining(String(codigo)),
      );
      expect(deps.aoReagendar).not.toHaveBeenCalled();
      expect(deps.aoMarcarIncerto).not.toHaveBeenCalled();
      expect(resumo.falharam).toBe(1);
    },
  );

  it('mensagem de campanha pausada ou cancelada não sai', async () => {
    const { canal, chamadasFetch } = criarCanal(new LojaIdempotenciaMemoria());
    const deps = dependencias(canal);

    const resumo = await processarLote(
      [envio({ campanhaStatus: 'pausada' }), envio({ id: 'e2', campanhaStatus: 'cancelada' })],
      deps,
    );

    expect(resumo.ignoradas).toBe(2);
    expect(chamadasFetch).toHaveLength(0);
    expect(deps.aoCancelar).toHaveBeenCalledTimes(2);
  });
});
