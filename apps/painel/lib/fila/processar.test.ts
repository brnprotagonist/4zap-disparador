import { describe, expect, it, vi } from 'vitest';
import { CanalKapso, LojaIdempotenciaMemoria } from '@4zap/whatsapp';
import type { RegistroEnvio } from '@4zap/whatsapp';
import {
  processarLote,
  MAX_TENTATIVAS_FILA,
  type DependenciasProcessamento,
  type EnvioDaFila,
} from './processar';

const NUMERO_TESTE = '+5511999990000';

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

interface CanalDeTeste {
  canal: CanalKapso;
  chamadasFetch: Array<{ url: string; init?: RequestInit | undefined }>;
}

function criarCanal(loja: LojaIdempotenciaMemoria): CanalDeTeste {
  const chamadasFetch: CanalDeTeste['chamadasFetch'] = [];
  const buscar = vi.fn(async (url: string, init?: RequestInit) => {
    chamadasFetch.push({ url, init });
    return new Response(
      JSON.stringify({
        messaging_product: 'whatsapp',
        messages: [{ id: 'wamid.TESTE1', messaging_product: 'whatsapp' }],
        contacts: [{ wa_id: '5511999990000' }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });
  const canal = new CanalKapso({
    chaveApi: 'chave-de-teste',
    idNumeroTelefone: 'telefone-de-teste',
    idContaWhatsApp: 'waba-de-teste',
    modo: 'sandbox',
    numerosTeste: ['5511999990000'],
    lojaIdempotencia: loja,
    buscar: buscar as never,
  });
  return { canal, chamadasFetch };
}

function dependencias(canal: CanalKapso): DependenciasProcessamento {
  return {
    canal,
    aoMarcarEnviada: vi.fn(async (id: string, idMensagem: string) => {
      void id;
      void idMensagem;
    }),
    aoMarcarFalha: vi.fn(async (id: string, erro: string) => {
      void id;
      void erro;
    }),
    aoReagendar: vi.fn(async (id: string, erro: string) => {
      void id;
      void erro;
    }),
    aoCancelar: vi.fn(async (id: string) => {
      void id;
    }),
  };
}

describe('processarLote', () => {
  it('envia a mensagem do modelo e marca a linha como enviada', async () => {
    const loja = new LojaIdempotenciaMemoria();
    const { canal, chamadasFetch } = criarCanal(loja);
    const deps = dependencias(canal);

    const resumo = await processarLote([envio()], deps);

    expect(resumo.enviadas).toBe(1);
    expect(chamadasFetch).toHaveLength(1);
    expect(deps.aoMarcarEnviada).toHaveBeenCalledWith('envio-1', 'wamid.TESTE1');
    // A chave de idempotência guardada prova o envio na próxima rodada.
    const registro: RegistroEnvio | undefined = await loja.obter('campanha-1:empresa-1');
    expect(registro?.idMensagem).toBe('wamid.TESTE1');
  });

  it('nunca envia duas vezes: queda depois do envio, nova rodada com a mesma chave', async () => {
    const loja = new LojaIdempotenciaMemoria();
    const { canal, chamadasFetch } = criarCanal(loja);

    // Rodada 1: a Kapso aceita, mas o processo "cai" antes de gravar o
    // status (erro propagado pela dependência de gravação).
    const primeira = dependencias(canal);
    primeira.aoMarcarEnviada = vi.fn(async () => {
      throw new Error('processo caiu depois do envio');
    });
    await expect(processarLote([envio()], primeira)).rejects.toThrow('caiu');
    expect(chamadasFetch).toHaveLength(1);

    // Rodada 2: a linha volta como `enviando` e é processada de novo.
    // A loja de idempotência tem a chave: o canal devolve o resultado
    // guardado SEM chamar a rede outra vez.
    const segunda = dependencias(canal);
    const resumo = await processarLote([envio({ tentativas: 2 })], segunda);

    expect(resumo.enviadas).toBe(1);
    expect(chamadasFetch).toHaveLength(1);
    expect(segunda.aoMarcarEnviada).toHaveBeenCalledWith('envio-1', 'wamid.TESTE1');
  });

  it('mensagem de campanha pausada ou cancelada não sai', async () => {
    const loja = new LojaIdempotenciaMemoria();
    const { canal, chamadasFetch } = criarCanal(loja);
    const deps = dependencias(canal);

    const resumo = await processarLote(
      [envio({ campanhaStatus: 'pausada' }), envio({ id: 'e2', campanhaStatus: 'cancelada' })],
      deps,
    );

    expect(resumo.ignoradas).toBe(2);
    expect(chamadasFetch).toHaveLength(0);
    expect(deps.aoCancelar).toHaveBeenCalledTimes(2);
  });

  it('nunca passa do restante de 250 empresas distintas em 24h: o que passa volta para a fila sem sair', async () => {
    const loja = new LojaIdempotenciaMemoria();
    const { canal, chamadasFetch } = criarCanal(loja);
    const deps = dependencias(canal);
    // Com limite 1 e o número de teste já contado nas últimas 24h, só ele
    // pode sair; as duas empresas novas aguardam a próxima rodada.
    deps.telefonesDistintosUltimas24h = [NUMERO_TESTE];
    deps.limiteDiario24h = 1;

    const resumo = await processarLote(
      [
        envio(),
        envio({
          id: 'e2',
          telefoneE164: '+5511888880001',
          chaveIdempotencia: 'campanha-1:empresa-2',
        }),
        envio({
          id: 'e3',
          telefoneE164: '+5511888880002',
          chaveIdempotencia: 'campanha-1:empresa-3',
        }),
      ],
      deps,
    );

    expect(resumo.adiadasLimite24h).toBe(2);
    expect(resumo.enviadas).toBe(1);
    expect(chamadasFetch).toHaveLength(1);
    expect(deps.aoReagendar).toHaveBeenCalledTimes(2);
    expect(deps.aoReagendar).toHaveBeenCalledWith('e2', expect.stringContaining('250 empresas'));
    expect(deps.aoReagendar).toHaveBeenCalledWith('e3', expect.stringContaining('250 empresas'));
  });

  it(`falha de envio volta para a fila até o teto de ${MAX_TENTATIVAS_FILA} tentativas`, async () => {
    const loja = new LojaIdempotenciaMemoria();
    const { canal } = criarCanal(loja);
    const deps = dependencias(canal);
    const foraDaLista = envio({ telefoneE164: '+5511888880000' });

    const primeira = await processarLote([foraDaLista], deps);
    expect(primeira.reagendadas).toBe(1);
    expect(deps.aoReagendar).toHaveBeenCalledOnce();

    const ultima = await processarLote(
      [envio({ telefoneE164: '+5511888880000', tentativas: MAX_TENTATIVAS_FILA })],
      deps,
    );
    expect(ultima.falharam).toBe(1);
    expect(deps.aoMarcarFalha).toHaveBeenCalledOnce();
  });
});
