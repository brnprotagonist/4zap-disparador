/**
 * Implementação Kapso do `CanalWhatsApp`. É o único arquivo (com o
 * webhook) que fala com a Kapso. Usa `fetch` direto: a API da Kapso é
 * um proxy da Meta Cloud API e não troca por um SDK aqui.
 *
 * Endpoints (ver README): envio em POST /{phone_number_id}/messages,
 * modelos em /{business_account_id}/message_templates, número em
 * /{phone_number_id} e uso do mês na Platform API.
 */

import type {
  BalaoModelo,
  CanalWhatsApp,
  CategoriaModelo,
  InfoModelo,
  InfoNumero,
  ModoCanal,
  NovoModelo,
  Qualidade,
  ResultadoEnvio,
  StatusModelo,
  UsoPeriodo,
} from './canal.js';
import {
  ErroCanalWhatsApp,
  ErroDestinoBloqueadoNoSandbox,
  ErroEnvioLivreForaDoSandbox,
  criarErroDoCodigo,
  mapearCodigoErro,
} from './erros.js';
import { LojaIdempotenciaMemoria, type LojaIdempotencia } from './idempotencia.js';

export type FuncaoFetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface ConfiguracaoKapso {
  chaveApi: string;
  /** ID do Número conectado na Kapso (phone_number_id da Meta). */
  idNumeroTelefone: string;
  /** ID da conta WhatsApp Business (WABA / business_account_id da Meta). */
  idContaWhatsApp: string;
  /** Modo lido de KAPSO_MODO: 'sandbox' trava destinos; o resto é produção. */
  modo: ModoCanal;
  /** Números de WHATSAPP_NUMEROS_TESTE (com ou sem formatação). */
  numerosTeste?: string[];
  lojaIdempotencia?: LojaIdempotencia;
  buscar?: FuncaoFetch;
  baseMeta?: string;
  basePlataforma?: string;
}

const BASE_META_PADRAO = 'https://api.kapso.ai/meta/whatsapp/v24.0';
const BASE_PLATAFORMA_PADRAO = 'https://api.kapso.ai/platform/v1';

/** Lê a configuração das variáveis de ambiente usadas pelo painel. */
export function configuracaoKapsoDeAmbiente(
  ambiente: Readonly<Record<string, string | undefined>>,
): ConfiguracaoKapso {
  const numerosTeste = (ambiente.WHATSAPP_NUMEROS_TESTE ?? '')
    .split(',')
    .map((n) => n.trim())
    .filter((n) => n.length > 0);
  return {
    chaveApi: ambiente.KAPSO_API_KEY ?? '',
    idNumeroTelefone: ambiente.KAPSO_PHONE_NUMBER_ID ?? '',
    idContaWhatsApp: ambiente.KAPSO_WABA_ID ?? '',
    modo: ambiente.KAPSO_MODO === 'sandbox' ? 'sandbox' : 'producao',
    numerosTeste,
  };
}

/** Só dígitos, para comparar destinos com a lista de teste sem formatação. */
function normalizarNumero(numero: string): string {
  return numero.replace(/\D/g, '');
}

function ehRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function textoDe(valor: unknown): string | undefined {
  return typeof valor === 'string' && valor.length > 0 ? valor : undefined;
}

function numeroDe(valor: unknown): number | undefined {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : undefined;
}

/** Extrai código e mensagem de um corpo de erro da Kapso/Meta. */
function extrairErro(corpo: unknown): { codigo?: number; mensagem?: string } {
  if (!ehRegistro(corpo)) return {};
  const erro = corpo.error;
  if (ehRegistro(erro)) {
    const codigo = numeroDe(erro.code);
    const mensagem = textoDe(erro.message);
    return {
      ...(codigo !== undefined ? { codigo } : {}),
      ...(mensagem !== undefined ? { mensagem } : {}),
    };
  }
  const codigoTexto = textoDe(corpo.code);
  const codigoNumerico =
    numeroDe(corpo.code) ?? (codigoTexto !== undefined ? Number(codigoTexto) : undefined);
  const mensagem = textoDe(erro);
  return {
    ...(codigoNumerico !== undefined && Number.isFinite(codigoNumerico)
      ? { codigo: codigoNumerico }
      : {}),
    ...(mensagem !== undefined ? { mensagem } : {}),
  };
}

function mapearQualidade(bruto: unknown): Qualidade {
  switch (bruto) {
    case 'GREEN':
      return 'verde';
    case 'YELLOW':
      return 'amarela';
    case 'RED':
      return 'vermelha';
    default:
      return 'desconhecida';
  }
}

function mapearStatusModelo(bruto: unknown): StatusModelo {
  switch (bruto) {
    case 'APPROVED':
      return 'aprovado';
    case 'PENDING':
      return 'pendente';
    case 'REJECTED':
      return 'reprovado';
    default:
      return 'desconhecido';
  }
}

function mapearCategoria(bruto: unknown): CategoriaModelo {
  switch (bruto) {
    case 'MARKETING':
      return 'marketing';
    case 'UTILITY':
      return 'utilidade';
    case 'AUTHENTICATION':
      return 'autenticacao';
    default:
      return 'desconhecida';
  }
}

const CATEGORIA_DA_KAPSO: Record<Exclude<CategoriaModelo, 'desconhecida'>, string> = {
  marketing: 'MARKETING',
  utilidade: 'UTILITY',
  autenticacao: 'AUTHENTICATION',
};

const LIMITE_24H_POR_TIER: Readonly<Record<string, number | null>> = {
  TIER_50: 50,
  TIER_250: 250,
  TIER_1K: 1000,
  TIER_10K: 10000,
  TIER_100K: 100000,
  TIER_UNLIMITED: null,
};

export class CanalKapso implements CanalWhatsApp {
  readonly #config: ConfiguracaoKapso;
  readonly #loja: LojaIdempotencia;
  readonly #buscar: FuncaoFetch;
  readonly #baseMeta: string;
  readonly #basePlataforma: string;
  readonly #numerosTeste: ReadonlySet<string>;
  readonly #emAndamento = new Map<string, Promise<ResultadoEnvio>>();

  constructor(config: ConfiguracaoKapso) {
    if (config.chaveApi.trim().length === 0) {
      throw new ErroCanalWhatsApp('Configuração Kapso sem chave de API (KAPSO_API_KEY).');
    }
    if (config.idNumeroTelefone.trim().length === 0) {
      throw new ErroCanalWhatsApp('Configuração Kapso sem o ID do número conectado.');
    }
    if (config.idContaWhatsApp.trim().length === 0) {
      throw new ErroCanalWhatsApp('Configuração Kapso sem o ID da conta WhatsApp (WABA).');
    }
    this.#config = config;
    this.#loja = config.lojaIdempotencia ?? new LojaIdempotenciaMemoria();
    this.#buscar = config.buscar ?? ((url, init) => fetch(url, init));
    this.#baseMeta = (config.baseMeta ?? BASE_META_PADRAO).replace(/\/+$/, '');
    this.#basePlataforma = (config.basePlataforma ?? BASE_PLATAFORMA_PADRAO).replace(/\/+$/, '');
    this.#numerosTeste = new Set((config.numerosTeste ?? []).map(normalizarNumero));
  }

  /** Cria o canal Kapso a partir da configuração explícita. */
  static criar(config: ConfiguracaoKapso): CanalKapso {
    return new CanalKapso(config);
  }

  async enviarModelo(entrada: {
    chaveIdempotencia: string;
    destino: string;
    balao: BalaoModelo;
  }): Promise<ResultadoEnvio> {
    this.#garantirDestinoPermitido(entrada.destino);
    const components: Record<string, unknown>[] = [];
    if (entrada.balao.imagemUrl !== undefined) {
      components.push({
        type: 'header',
        parameters: [{ type: 'image', image: { link: entrada.balao.imagemUrl } }],
      });
    }
    if (entrada.balao.variaveis.length > 0) {
      components.push({
        type: 'body',
        parameters: entrada.balao.variaveis.map((texto) => ({ type: 'text', text: texto })),
      });
    }
    return this.#enviar(entrada.chaveIdempotencia, entrada.destino, {
      messaging_product: 'whatsapp',
      to: normalizarNumero(entrada.destino),
      type: 'template',
      template: {
        name: entrada.balao.nomeModelo,
        language: { code: entrada.balao.idioma },
        ...(components.length > 0 ? { components } : {}),
      },
    });
  }

  async enviarTextoLivre(entrada: {
    chaveIdempotencia: string;
    destino: string;
    texto: string;
  }): Promise<ResultadoEnvio> {
    this.#garantirEnvioLivrePermitido(entrada.destino);
    return this.#enviar(entrada.chaveIdempotencia, entrada.destino, {
      messaging_product: 'whatsapp',
      to: normalizarNumero(entrada.destino),
      type: 'text',
      text: { body: entrada.texto },
    });
  }

  async enviarImagemLivre(entrada: {
    chaveIdempotencia: string;
    destino: string;
    imagemUrl: string;
    legenda?: string;
  }): Promise<ResultadoEnvio> {
    this.#garantirEnvioLivrePermitido(entrada.destino);
    return this.#enviar(entrada.chaveIdempotencia, entrada.destino, {
      messaging_product: 'whatsapp',
      to: normalizarNumero(entrada.destino),
      type: 'image',
      image: {
        link: entrada.imagemUrl,
        ...(entrada.legenda !== undefined ? { caption: entrada.legenda } : {}),
      },
    });
  }

  async criarModelo(modelo: NovoModelo): Promise<{ id: string; status: StatusModelo }> {
    const componentes: Record<string, unknown>[] = [];
    if (modelo.imagemExemplo !== undefined) {
      componentes.push({
        type: 'HEADER',
        format: 'IMAGE',
        example: { header_handle: [modelo.imagemExemplo] },
      });
    }
    const totalVariaveis = contarVariaveisPosicionais(modelo.corpo);
    const exemplos =
      modelo.exemplosVariaveis ??
      Array.from({ length: totalVariaveis }, (_v, i) => `Exemplo ${i + 1}`);
    componentes.push({
      type: 'BODY',
      text: modelo.corpo,
      ...(totalVariaveis > 0 ? { example: { body_text: [exemplos] } } : {}),
    });
    const corpo = await this.#pedirJson(
      `${this.#baseMeta}/${this.#config.idContaWhatsApp}/message_templates`,
      {
        method: 'POST',
        body: {
          name: modelo.nome,
          category: CATEGORIA_DA_KAPSO[modelo.categoria],
          language: modelo.idioma,
          ...(totalVariaveis > 0 ? { parameter_format: 'POSITIONAL' } : {}),
          components: componentes,
        },
      },
    );
    if (!ehRegistro(corpo) || textoDe(corpo.id) === undefined) {
      throw new ErroCanalWhatsApp('A Kapso não devolveu o ID do modelo criado.');
    }
    return { id: textoDe(corpo.id) as string, status: mapearStatusModelo(corpo.status) };
  }

  async lerModelo(nome: string): Promise<InfoModelo> {
    const corpo = await this.#pedirJson(
      `${this.#baseMeta}/${this.#config.idContaWhatsApp}/message_templates?name=${encodeURIComponent(nome)}`,
      { method: 'GET' },
    );
    const lista = ehRegistro(corpo) && Array.isArray(corpo.data) ? corpo.data : [];
    const encontrado = lista.find(
      (item): item is Record<string, unknown> => ehRegistro(item) && item.name === nome,
    );
    if (encontrado === undefined) {
      throw new ErroCanalWhatsApp(`Modelo "${nome}" não encontrado na conta.`);
    }
    return {
      id: textoDe(encontrado.id) ?? '',
      nome: textoDe(encontrado.name) ?? nome,
      idioma: textoDe(encontrado.language) ?? '',
      status: mapearStatusModelo(encontrado.status),
      categoria: mapearCategoria(encontrado.category),
      qualidade: mapearQualidade(encontrado.quality_rating),
    };
  }

  async lerQualidadeNumero(): Promise<InfoNumero> {
    const campos = 'quality_rating,messaging_limit_tier,throughput';
    const corpo = await this.#pedirJson(
      `${this.#baseMeta}/${this.#config.idNumeroTelefone}?fields=${campos}`,
      { method: 'GET' },
    );
    if (!ehRegistro(corpo)) {
      throw new ErroCanalWhatsApp('A Kapso não devolveu os dados do número.');
    }
    const tier = textoDe(corpo.messaging_limit_tier) ?? '';
    return {
      qualidade: mapearQualidade(corpo.quality_rating),
      limiteTier: tier,
      limiteEmpresas24h: LIMITE_24H_POR_TIER[tier] ?? null,
    };
  }

  async lerUsoMes(entrada: { inicio: string; fim: string }): Promise<UsoPeriodo> {
    const consulta = new URLSearchParams({
      start_time: entrada.inicio,
      end_time: entrada.fim,
    });
    const corpo = await this.#pedirJson(
      `${this.#basePlataforma}/whatsapp/accounts/${this.#config.idContaWhatsApp}/usage?${consulta.toString()}`,
      { method: 'GET' },
    );
    const dados = ehRegistro(corpo) && ehRegistro(corpo.data) ? corpo.data : undefined;
    if (dados === undefined || !ehRegistro(dados.totals) || !Array.isArray(dados.breakdown)) {
      throw new ErroCanalWhatsApp('A Kapso não devolveu o uso do período.');
    }
    const mensagens = dados.breakdown.reduce<number>((soma, item) => {
      if (!ehRegistro(item) || item.usage_kind !== 'messaging') return soma;
      return soma + (numeroDe(item.billable_messages) ?? 0);
    }, 0);
    return {
      inicio: entrada.inicio,
      fim: entrada.fim,
      moeda: textoDe(dados.currency) ?? 'USD',
      mensagensFaturaveis: mensagens,
      custoMicroUnidade: numeroDe(dados.totals.customer_charge_micro_usd) ?? 0,
    };
  }

  /** Trava do Modo sandbox: destino fora da lista falha antes de qualquer rede. */
  #garantirDestinoPermitido(destino: string): void {
    if (this.#config.modo !== 'sandbox') return;
    if (!this.#numerosTeste.has(normalizarNumero(destino))) {
      throw new ErroDestinoBloqueadoNoSandbox(destino);
    }
  }

  /** Envio livre: só sandbox, e só para a lista de teste. */
  #garantirEnvioLivrePermitido(destino: string): void {
    if (this.#config.modo !== 'sandbox') {
      throw new ErroEnvioLivreForaDoSandbox();
    }
    this.#garantirDestinoPermitido(destino);
  }

  async #enviar(
    chaveIdempotencia: string,
    destino: string,
    corpo: Record<string, unknown>,
  ): Promise<ResultadoEnvio> {
    validarChaveIdempotencia(chaveIdempotencia);
    const jaGuardado = await this.#loja.obter(chaveIdempotencia);
    if (jaGuardado !== undefined) {
      return {
        idMensagem: jaGuardado.idMensagem,
        destino: jaGuardado.destino,
        chaveIdempotencia,
      };
    }
    const emAndamento = this.#emAndamento.get(chaveIdempotencia);
    if (emAndamento !== undefined) return emAndamento;

    const promessa = this.#enviarDeVerdade(chaveIdempotencia, destino, corpo).finally(() => {
      this.#emAndamento.delete(chaveIdempotencia);
    });
    this.#emAndamento.set(chaveIdempotencia, promessa);
    return promessa;
  }

  async #enviarDeVerdade(
    chaveIdempotencia: string,
    destino: string,
    corpo: Record<string, unknown>,
  ): Promise<ResultadoEnvio> {
    const resposta = await this.#pedirJson(
      `${this.#baseMeta}/${this.#config.idNumeroTelefone}/messages`,
      {
        method: 'POST',
        body: { ...corpo, biz_opaque_callback_data: chaveIdempotencia },
      },
    );
    const idMensagem = extrairIdMensagem(resposta);
    if (idMensagem === undefined) {
      throw new ErroCanalWhatsApp('A Kapso não devolveu o ID da mensagem enviada.');
    }
    await this.#loja.guardar({ chaveIdempotencia, idMensagem, destino });
    return { idMensagem, destino, chaveIdempotencia };
  }

  async #pedirJson(
    url: string,
    opcoes: { method: 'GET' | 'POST'; body?: Record<string, unknown> },
  ): Promise<unknown> {
    let resposta: Response;
    try {
      resposta = await this.#buscar(url, {
        method: opcoes.method,
        headers: {
          'X-API-Key': this.#config.chaveApi,
          'Content-Type': 'application/json',
        },
        ...(opcoes.body !== undefined ? { body: JSON.stringify(opcoes.body) } : {}),
      });
    } catch (causa) {
      throw new ErroCanalWhatsApp('Falha de rede ao falar com a Kapso.', { causa });
    }
    const texto = await resposta.text();
    let corpo: unknown;
    try {
      corpo = texto.length > 0 ? (JSON.parse(texto) as unknown) : undefined;
    } catch {
      corpo = undefined;
    }
    if (!resposta.ok) {
      const { codigo, mensagem } = extrairErro(corpo);
      const info = codigo !== undefined ? mapearCodigoErro(codigo) : undefined;
      throw criarErroDoCodigo(
        codigo,
        info?.significado ?? mensagem ?? `A Kapso respondeu HTTP ${resposta.status}.`,
      );
    }
    return corpo;
  }
}

/** Cria o canal Kapso a partir da configuração explícita. */
export function criarCanalKapso(config: ConfiguracaoKapso): CanalKapso {
  return new CanalKapso(config);
}

function validarChaveIdempotencia(chave: string): void {
  if (chave.trim().length === 0) {
    throw new ErroCanalWhatsApp('Cada envio precisa de uma chave de idempotência.');
  }
  if (chave.length > 512) {
    throw new ErroCanalWhatsApp(
      'Chave de idempotência maior que 512 caracteres (limite do provedor).',
    );
  }
}

function contarVariaveisPosicionais(corpo: string): number {
  let maior = 0;
  for (const correspondencia of corpo.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) {
    const n = Number(correspondencia[1]);
    if (Number.isFinite(n) && n > maior) maior = n;
  }
  return maior;
}

function extrairIdMensagem(corpo: unknown): string | undefined {
  if (!ehRegistro(corpo) || !Array.isArray(corpo.messages)) return undefined;
  const primeira = corpo.messages[0];
  return ehRegistro(primeira) ? textoDe(primeira.id) : undefined;
}
