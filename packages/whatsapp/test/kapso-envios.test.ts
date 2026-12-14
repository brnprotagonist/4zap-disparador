import { describe, expect, it } from 'vitest';
import {
  ErroDestinoBloqueadoNoSandbox,
  ErroEnvioLivreForaDoSandbox,
  ErroLimiteDeEnvios,
  ErroLimiteMarketingPorPessoa,
  ErroNumeroSemWhatsApp,
  ErroParouDeReceberMarketing,
  configuracaoKapsoDeAmbiente,
} from '../src/index.js';
import envioOk from './fixtures/envio-ok.json' with { type: 'json' };
import erro131026 from './fixtures/erro-131026.json' with { type: 'json' };
import erro131048 from './fixtures/erro-131048.json' with { type: 'json' };
import erro131049 from './fixtures/erro-131049.json' with { type: 'json' };
import erro131050 from './fixtures/erro-131050.json' with { type: 'json' };
import { corpoDaChamada, criarCanal, criarFetchEspiao } from './helpers.js';

const BALAO = {
  nomeModelo: 'oferta_embalagens',
  idioma: 'pt_BR',
  imagemUrl: 'https://exemplo.com/foto.jpg',
  variaveis: ['Empresa Exemplo', 'caixas'],
};

describe('enviarModelo', () => {
  it('monta o payload do Modelo com imagem e variáveis e devolve o id', async () => {
    const { buscar, chamadas } = criarFetchEspiao(envioOk);
    const canal = criarCanal('producao', buscar);

    const resultado = await canal.enviarModelo({
      chaveIdempotencia: 'envio-1',
      destino: '5511888887777',
      balao: BALAO,
    });

    expect(resultado.idMensagem).toBe('wamid.HBgNMTExMTExMTExMTExMTExMQ==');
    expect(resultado.chaveIdempotencia).toBe('envio-1');
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.[0]).toContain('/1906385232743451/messages');
    expect((chamadas[0]?.[1]?.headers as Record<string, string>)['X-API-Key']).toBe(
      'chave-de-teste',
    );
    const corpo = corpoDaChamada(chamadas, 0);
    expect(corpo.type).toBe('template');
    expect(corpo.to).toBe('5511888887777');
    expect(corpo.biz_opaque_callback_data).toBe('envio-1');
    const template = corpo.template as Record<string, unknown>;
    expect(template.name).toBe('oferta_embalagens');
    expect(template.language).toEqual({ code: 'pt_BR' });
    expect(template.components).toEqual([
      {
        type: 'header',
        parameters: [{ type: 'image', image: { link: 'https://exemplo.com/foto.jpg' } }],
      },
      {
        type: 'body',
        parameters: [
          { type: 'text', text: 'Empresa Exemplo' },
          { type: 'text', text: 'caixas' },
        ],
      },
    ]);
  });
});

describe('trava de sandbox', () => {
  it('bloqueia destino fora WHATSAPP_NUMEROS_TESTE antes de qualquer chamada', async () => {
    const { buscar, chamadas } = criarFetchEspiao(envioOk);
    const canal = criarCanal('sandbox', buscar);

    await expect(
      canal.enviarModelo({
        chaveIdempotencia: 'envio-bloqueado',
        destino: '5511777776666',
        balao: BALAO,
      }),
    ).rejects.toBeInstanceOf(ErroDestinoBloqueadoNoSandbox);
    expect(chamadas).toHaveLength(0);
  });

  it('permite o número de teste mesmo com formatação diferente', async () => {
    const { buscar, chamadas } = criarFetchEspiao(envioOk);
    const canal = criarCanal('sandbox', buscar);

    const resultado = await canal.enviarModelo({
      chaveIdempotencia: 'envio-teste',
      destino: '5511999998888',
      balao: BALAO,
    });

    expect(resultado.idMensagem).toContain('wamid.');
    expect(chamadas).toHaveLength(1);
  });

  it('bloqueia texto livre em produção antes da rede', async () => {
    const { buscar, chamadas } = criarFetchEspiao(envioOk);
    const canal = criarCanal('producao', buscar);

    await expect(
      canal.enviarTextoLivre({
        chaveIdempotencia: 'texto-prod',
        destino: '5511999998888',
        texto: 'oi',
      }),
    ).rejects.toBeInstanceOf(ErroEnvioLivreForaDoSandbox);
    expect(chamadas).toHaveLength(0);
  });

  it('envia texto livre no sandbox para o número de teste', async () => {
    const { buscar, chamadas } = criarFetchEspiao(envioOk);
    const canal = criarCanal('sandbox', buscar);

    await canal.enviarTextoLivre({
      chaveIdempotencia: 'texto-sandbox',
      destino: '+55 11 99999-8888',
      texto: 'teste de envio',
    });

    const corpo = corpoDaChamada(chamadas, 0);
    expect(corpo.type).toBe('text');
    expect(corpo.to).toBe('5511999998888');
    expect(corpo.text).toEqual({ body: 'teste de envio' });
  });

  it('envia imagem livre com legenda no sandbox', async () => {
    const { buscar, chamadas } = criarFetchEspiao(envioOk);
    const canal = criarCanal('sandbox', buscar);

    await canal.enviarImagemLivre({
      chaveIdempotencia: 'imagem-sandbox',
      destino: '5511999998888',
      imagemUrl: 'https://exemplo.com/foto.jpg',
      legenda: 'foto do teste',
    });

    const corpo = corpoDaChamada(chamadas, 0);
    expect(corpo.type).toBe('image');
    expect(corpo.image).toEqual({
      link: 'https://exemplo.com/foto.jpg',
      caption: 'foto do teste',
    });
  });
});

describe('idempotência', () => {
  it('a mesma chave nunca sai duas vezes', async () => {
    const { buscar, chamadas } = criarFetchEspiao(envioOk);
    const canal = criarCanal('producao', buscar);
    const entrada = {
      chaveIdempotencia: 'envio-unico',
      destino: '5511888887777',
      balao: BALAO,
    };

    const primeira = await canal.enviarModelo(entrada);
    const segunda = await canal.enviarModelo(entrada);

    expect(segunda.idMensagem).toBe(primeira.idMensagem);
    expect(chamadas).toHaveLength(1);
  });

  it('chamadas concorrentes com a mesma chave fazem uma só chamada', async () => {
    const { buscar, chamadas } = criarFetchEspiao(envioOk);
    const canal = criarCanal('producao', buscar);
    const entrada = {
      chaveIdempotencia: 'envio-concorrente',
      destino: '5511888887777',
      balao: BALAO,
    };

    const [a, b] = await Promise.all([canal.enviarModelo(entrada), canal.enviarModelo(entrada)]);

    expect(b.idMensagem).toBe(a.idMensagem);
    expect(chamadas).toHaveLength(1);
  });

  it('chave vazia falha antes da rede', async () => {
    const { buscar, chamadas } = criarFetchEspiao(envioOk);
    const canal = criarCanal('producao', buscar);

    await expect(
      canal.enviarModelo({
        chaveIdempotencia: '  ',
        destino: '5511888887777',
        balao: BALAO,
      }),
    ).rejects.toThrow(/chave de idempotência/);
    expect(chamadas).toHaveLength(0);
  });
});

describe('códigos de erro mapeados', () => {
  it.each([
    [erro131026, ErroNumeroSemWhatsApp, 131026, false, /não tem WhatsApp/],
    [erro131048, ErroLimiteDeEnvios, 131048, true, /pausar/i],
    [erro131049, ErroLimiteMarketingPorPessoa, 131049, true, /pausar/i],
    [erro131050, ErroParouDeReceberMarketing, 131050, false, /parou de receber/],
  ] as const)(
    'o erro %o vira o tipo próprio com pausarCampanha=%s',
    async (fixture, classe, codigo, pausar, significado) => {
      const { buscar } = criarFetchEspiao(fixture, 400);
      const canal = criarCanal('producao', buscar);

      const falha = await canal
        .enviarModelo({
          chaveIdempotencia: `envio-erro-${codigo}`,
          destino: '5511888887777',
          balao: BALAO,
        })
        .catch((erro: unknown) => erro);

      expect(falha).toBeInstanceOf(classe);
      expect(falha).toMatchObject({ codigo, pausarCampanha: pausar });
      expect((falha as ErroNumeroSemWhatsApp).infoMapeada?.significado).toMatch(significado);
    },
  );
});

describe('configuracaoKapsoDeAmbiente', () => {
  it('lê KAPSO_MODO=sandbox e a lista de números de teste', () => {
    const config = configuracaoKapsoDeAmbiente({
      KAPSO_API_KEY: 'k',
      KAPSO_MODO: 'sandbox',
      WHATSAPP_NUMEROS_TESTE: '5511999998888, +55 11 97777-6666',
    });
    expect(config.modo).toBe('sandbox');
    expect(config.numerosTeste).toEqual(['5511999998888', '+55 11 97777-6666']);
  });

  it('qualquer outro KAPSO_MODO é produção', () => {
    expect(configuracaoKapsoDeAmbiente({}).modo).toBe('producao');
    expect(configuracaoKapsoDeAmbiente({ KAPSO_MODO: 'live' }).modo).toBe('producao');
  });
});
