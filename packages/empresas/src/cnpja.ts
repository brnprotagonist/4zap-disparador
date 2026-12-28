/**
 * Cliente do CNPJá para a Busca de empresas: pesquisa estabelecimentos
 * por CNAE (atividade econômica), cidade/UF e situação cadastral.
 *
 * Documentação (consultada em 2026-12-14):
 * - Pesquisa: GET https://api.cnpja.com/v2/establishments, chave integral
 *   no cabeçalho `Authorization` (sem `Bearer`). A pesquisa usa só dados
 *   em cache; cada página consome consultas em cache conforme o número
 *   de registros retornados (mínimo de 1 por página).
 *   https://cnpja.com/docs/api/cnpj-search.md
 * - Filtros da API: `primaryActivity.code.in=<CNAE>` (atividade
 *   principal; `economicActivities.code.some` também casa as secundárias e
 *   traz supermercados numa busca por padarias), `status.code.in=ACTIVE,...`,
 *   `address.state.in=SP,...`, `address.municipality.in=<código IBGE de 7
 *   dígitos>` e telefones móveis com `phones.type.code.some=MOBILE`. Não há
 *   filtro pelo nome do município, e a busca livre (`search`) casa texto em
 *   qualquer campo: o nome da cidade vira código IBGE antes (ibge.ts).
 * - Limites do plano grátis: 5 requisições por segundo (e simultâneas),
 *   100 consultas em tempo real e 1.000 em cache por mês. Cota esgotada
 *   responde 402; excesso de ritmo, 429.
 *   https://cnpja.com/docs/api/limits-and-errors e
 *   https://cnpja.com/docs/billing/plans
 * - A API não expõe saldo/cota nas respostas (“As respostas não têm
 *   cabeçalhos de custo ou saldo”): o consumo oficial fica no painel do
 *   CNPJá, em Ajustes > Consumo. Aqui o uso é estimado localmente, a
 *   partir das páginas lidas (1 consulta em cache por registro, mínimo
 *   de 1 por página), e este cliente espaça as requisições para respeitar
 *   o limite de 5 por segundo.
 */

import { ErroCnpja, ErroCotaCnpjaEsgotada } from './erros.js';
import { codigosIbgeDasCidades } from './ibge.js';
import { meiDoRegistroCnpja, REGIMES_SEM_MEI } from './mei.js';
import { primeiroCelularE164 } from './telefone.js';

export type FuncaoFetch = (url: string, init?: RequestInit) => Promise<Response>;

export type SituacaoEmpresa = 'ativa' | 'suspensa' | 'inapta' | 'baixada' | 'nula';

/** Situação cadastral do CNPJá (`status.code`) para cada situação nossa. */
export const CODIGO_SITUACAO_CNPJA: Readonly<Record<SituacaoEmpresa, string>> = {
  ativa: 'ACTIVE',
  suspensa: 'SUSPENDED',
  inapta: 'NONCOMPLIANT',
  baixada: 'CLOSED',
  nula: 'VOID',
};

export const SITUACAO_DO_CODIGO_CNPJA: Readonly<Record<string, SituacaoEmpresa>> =
  Object.fromEntries(
    Object.entries(CODIGO_SITUACAO_CNPJA).map(([nome, codigo]) => [codigo, nome]),
  ) as Record<string, SituacaoEmpresa>;

export interface FiltrosBuscaEmpresas {
  /** Códigos CNAE de 7 dígitos da atividade principal. */
  cnaes?: string[];
  /**
   * Nomes de cidades, ex.: "São Paulo". Cada nome vira o código IBGE do
   * município, procurado nas `ufs` quando houver. Nome desconhecido falha
   * com ErroCnpja. Ignorado quando `codigosMunicipioIbge` vem preenchido.
   */
  cidades?: string[];
  /** Códigos IBGE de município (7 dígitos), filtro direto da API. */
  codigosMunicipioIbge?: string[];
  /** UFs de 2 letras, ex.: SP. */
  ufs?: string[];
  /** Situações cadastrais; padrão: só ativas. */
  situacoes?: SituacaoEmpresa[];
  /** Quantidade máxima de empresas a retornar (padrão 50, teto 250 por padrão). */
  limite?: number;
  /** Quando true, pede só estabelecimentos com celular e descarta o resto. */
  somenteCelular?: boolean;
  /** Cursor devolvido pela pesquisa anterior; busca a página seguinte. */
  cursor?: string;
}

export interface EmpresaEncontrada {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  atividadeCodigo: string;
  atividadeDescricao: string;
  cidade: string;
  uf: string;
  /** Código do CNPJá, ex.: ACTIVE. */
  situacaoCodigo: string;
  situacao: SituacaoEmpresa | 'desconhecida';
  /** Celular em E.164 do Brasil, quando houver telefone móvel. */
  celular?: string;
  /** MEI pelo SIMEI ou pela natureza jurídica; null quando o CNPJá não traz sinal (ver mei.ts). */
  ehMei: boolean | null;
}

export interface ResultadoBuscaEmpresas {
  empresas: EmpresaEncontrada[];
  /** Total de registros que atendem à pesquisa (primeira página). */
  total: number;
  /** Cursor da próxima página, quando o CNPJá ainda tem registros. */
  nextCursor?: string;
  /** Estimativa de consultas em cache consumidas por esta busca. */
  consultasCacheEstimadas: number;
}

/** Uso estimado das buscas feitas por este cliente + limites do plano grátis. */
export interface UsoCnpja {
  requisicoes: number;
  consultasCacheEstimadas: number;
  limiteRequisicoesPorSegundo: number;
  cotaCacheMensalPlanoFree: number;
  cotaTempoRealMensalPlanoFree: number;
  /** Onde está o saldo oficial: a API não devolve cota nas respostas. */
  saldoOficial: string;
}

export interface ConfiguracaoCnpja {
  chaveApi: string;
  buscar?: FuncaoFetch;
  baseUrl?: string;
  /** Intervalo mínimo entre requisições (padrão 200 ms = 5 por segundo). */
  intervaloMinimoMs?: number;
  /** Relógio e sono injetáveis para testes determinísticos. */
  agora?: () => number;
  dormir?: (ms: number) => Promise<void>;
}

const BASE_PADRAO = 'https://api.cnpja.com';
export const LIMITE_REQUISICOES_POR_SEGUNDO_PLANO_FREE = 5;
export const COTA_CACHE_MENSAL_PLANO_FREE = 1000;
export const COTA_TEMPO_REAL_MENSAL_PLANO_FREE = 100;
const TAMANHO_PAGINA = 100;
const MAXIMO_PAGINAS = 25;
const CURSOR_MAXIMO_CARACTERES = 256;
const CURSOR_PADRAO = /^[A-Za-z0-9_=-]+$/;

/** Cursor do CNPJá: texto curto, sem caracteres de URL, host ou caminho. */
export function ehCursorCnpjaValido(valor: unknown): valor is string {
  return (
    typeof valor === 'string' &&
    valor.length > 0 &&
    valor.length <= CURSOR_MAXIMO_CARACTERES &&
    CURSOR_PADRAO.test(valor)
  );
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

function codigoDe(valor: unknown): string | undefined {
  return ehRegistro(valor) ? textoDe(valor.code) : undefined;
}

interface TelefoneCnpja {
  numero: string;
  tipoCodigo?: string;
}

function telefonesDe(valor: unknown): TelefoneCnpja[] {
  if (!Array.isArray(valor)) return [];
  const telefones: TelefoneCnpja[] = [];
  for (const item of valor) {
    if (!ehRegistro(item)) continue;
    const numero = textoDe(item.number);
    if (numero === undefined) continue;
    const tipoCodigo = codigoDe(item.type);
    telefones.push(tipoCodigo !== undefined ? { numero, tipoCodigo } : { numero });
  }
  return telefones;
}

/** Converte um registro do CNPJá para EmpresaEncontrada; ignora o que falta. */
function empresaDeRegistro(registro: Record<string, unknown>): EmpresaEncontrada | undefined {
  const cnpj = textoDe(registro.taxId)?.replace(/\D/g, '');
  const empresa = ehRegistro(registro.company) ? registro.company : undefined;
  const razaoSocial = empresa ? textoDe(empresa.legalName) : undefined;
  if (cnpj === undefined || cnpj.length !== 14 || razaoSocial === undefined) return undefined;
  const endereco = ehRegistro(registro.address) ? registro.address : undefined;
  const atividade = ehRegistro(registro.primaryActivity) ? registro.primaryActivity : undefined;
  const situacaoCodigo = codigoDe(registro.status) ?? '';
  const celular = primeiroCelularE164(telefonesDe(registro.phones));
  const nomeFantasia = textoDe(registro.tradeName);
  return {
    cnpj,
    razaoSocial,
    ...(nomeFantasia !== undefined ? { nomeFantasia } : {}),
    atividadeCodigo: (atividade ? textoDe(atividade.code) : undefined) ?? '',
    atividadeDescricao: (atividade ? textoDe(atividade.label) : undefined) ?? '',
    cidade: (endereco ? textoDe(endereco.city) : undefined) ?? '',
    uf: (endereco ? textoDe(endereco.state) : undefined) ?? '',
    situacaoCodigo,
    situacao: SITUACAO_DO_CODIGO_CNPJA[situacaoCodigo] ?? 'desconhecida',
    ...(celular !== undefined ? { celular } : {}),
    ehMei: meiDoRegistroCnpja(empresa),
  };
}

interface PaginaCnpja {
  total: number;
  nextCursor?: string | undefined;
  registros: Record<string, unknown>[];
}

export class ClienteCnpja {
  readonly #chaveApi: string;
  readonly #buscar: FuncaoFetch;
  readonly #baseUrl: string;
  readonly #intervaloMs: number;
  readonly #agora: () => number;
  readonly #dormir: (ms: number) => Promise<void>;
  #ultimaRequisicaoEm = Number.NEGATIVE_INFINITY;
  #requisicoes = 0;
  #consultasCacheEstimadas = 0;

  constructor(config: ConfiguracaoCnpja) {
    if (config.chaveApi.trim().length === 0) {
      throw new ErroCnpja('Configuração do CNPJá sem chave de API (CNPJA_API_KEY).');
    }
    this.#chaveApi = config.chaveApi;
    this.#buscar = config.buscar ?? ((url, init) => fetch(url, init));
    this.#baseUrl = (config.baseUrl ?? BASE_PADRAO).replace(/\/+$/, '');
    const intervalo = config.intervaloMinimoMs ?? 1000 / LIMITE_REQUISICOES_POR_SEGUNDO_PLANO_FREE;
    this.#intervaloMs = Math.max(intervalo, 0);
    this.#agora = config.agora ?? (() => Date.now());
    this.#dormir = config.dormir ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  static criar(config: ConfiguracaoCnpja): ClienteCnpja {
    return new ClienteCnpja(config);
  }

  /** Uso estimado nesta sessão do cliente e os limites do plano grátis. */
  lerUso(): UsoCnpja {
    return {
      requisicoes: this.#requisicoes,
      consultasCacheEstimadas: this.#consultasCacheEstimadas,
      limiteRequisicoesPorSegundo: LIMITE_REQUISICOES_POR_SEGUNDO_PLANO_FREE,
      cotaCacheMensalPlanoFree: COTA_CACHE_MENSAL_PLANO_FREE,
      cotaTempoRealMensalPlanoFree: COTA_TEMPO_REAL_MENSAL_PLANO_FREE,
      saldoOficial: 'Painel do CNPJá, em Ajustes > Consumo (a API não devolve a cota).',
    };
  }

  /**
   * Pesquisa empresas pelos filtros. Sem códigos IBGE, os nomes das
   * cidades viram códigos IBGE antes da consulta ao CNPJá.
   */
  async pesquisar(filtros: FiltrosBuscaEmpresas): Promise<ResultadoBuscaEmpresas> {
    if (filtros.cursor !== undefined && !ehCursorCnpjaValido(filtros.cursor)) {
      throw new ErroCnpja('Cursor de busca inválido.');
    }
    const limite = Math.min(Math.max(Math.trunc(filtros.limite ?? 50), 1), 1000);
    const ufs = (filtros.ufs ?? []).map((uf) => uf.trim().toUpperCase()).filter(Boolean);
    const cidades = (filtros.cidades ?? []).filter((cidade) => cidade.trim().length > 0);
    const codigosIbge =
      filtros.cursor !== undefined
        ? []
        : filtros.codigosMunicipioIbge?.length
          ? filtros.codigosMunicipioIbge.filter((c) => /^\d{7}$/.test(c))
          : cidades.length > 0
            ? await codigosIbgeDasCidades(cidades, ufs, this.#buscar)
            : [];

    const encontradas = new Map<string, EmpresaEncontrada>();
    const { total, consultas, nextCursor } = await this.#pesquisarPaginas(
      filtros,
      ufs,
      codigosIbge,
      limite,
      encontradas,
    );
    const empresas = [...encontradas.values()].slice(0, limite);
    return {
      empresas,
      total,
      ...(nextCursor !== undefined ? { nextCursor } : {}),
      consultasCacheEstimadas: consultas,
    };
  }

  async #pesquisarPaginas(
    filtros: FiltrosBuscaEmpresas,
    ufs: string[],
    codigosIbge: string[],
    limite: number,
    encontradas: Map<string, EmpresaEncontrada>,
  ): Promise<{ total: number; consultas: number; nextCursor?: string | undefined }> {
    const parametros = new URLSearchParams();
    const cnaes = (filtros.cnaes ?? []).map((c) => c.replace(/\D/g, '')).filter(Boolean);
    if (cnaes.length > 0) parametros.set('primaryActivity.code.in', cnaes.join(','));
    const situacoes: SituacaoEmpresa[] =
      filtros.situacoes && filtros.situacoes.length > 0 ? filtros.situacoes : ['ativa'];
    parametros.set('status.code.in', situacoes.map((s) => CODIGO_SITUACAO_CNPJA[s]).join(','));
    if (ufs.length > 0) parametros.set('address.state.in', ufs.join(','));
    if (codigosIbge.length > 0) parametros.set('address.municipality.in', codigosIbge.join(','));
    if (filtros.somenteCelular === true) parametros.set('phones.type.code.some', 'MOBILE');
    // MEI nunca entra na Lista limpa: fora da pesquisa, ele também não gasta a cota.
    parametros.set('company.taxRegime.type.code.in', REGIMES_SEM_MEI.join(','));
    parametros.set('limit', String(Math.min(TAMANHO_PAGINA, limite)));

    let total = 0;
    let consultas = 0;
    let cursor: string | undefined = filtros.cursor;
    for (let pagina = 0; pagina < MAXIMO_PAGINAS; pagina += 1) {
      const consulta = new URLSearchParams(parametros);
      if (cursor !== undefined) {
        // O cursor não combina com nenhum outro parâmetro.
        const soCursor = new URLSearchParams({ cursor });
        const corpo = await this.#pedirPagina(soCursor);
        consultas += corpo.consultas;
        total = corpo.pagina.total;
        for (const registro of corpo.pagina.registros) {
          this.#incluir(registro, filtros, encontradas);
        }
        cursor = corpo.pagina.nextCursor;
      } else {
        const corpo = await this.#pedirPagina(consulta);
        consultas += corpo.consultas;
        total = corpo.pagina.total;
        for (const registro of corpo.pagina.registros) {
          this.#incluir(registro, filtros, encontradas);
        }
        cursor = corpo.pagina.nextCursor;
      }
      if (cursor === undefined || encontradas.size >= limite) break;
    }
    return { total, consultas, ...(cursor !== undefined ? { nextCursor: cursor } : {}) };
  }

  #incluir(
    registro: Record<string, unknown>,
    filtros: FiltrosBuscaEmpresas,
    encontradas: Map<string, EmpresaEncontrada>,
  ): void {
    const empresa = empresaDeRegistro(registro);
    if (empresa === undefined) return;
    if (filtros.somenteCelular === true && empresa.celular === undefined) return;
    if (!encontradas.has(empresa.cnpj)) encontradas.set(empresa.cnpj, empresa);
  }

  async #pedirPagina(
    parametros: URLSearchParams,
  ): Promise<{ pagina: PaginaCnpja; consultas: number }> {
    const corpo = (await this.#pedirJson(
      `${this.#baseUrl}/v2/establishments?${parametros.toString()}`,
    )) as unknown;
    if (!ehRegistro(corpo) || !Array.isArray(corpo.records)) {
      throw new ErroCnpja('O CNPJá não devolveu a lista de empresas esperada.');
    }
    const registros = corpo.records.filter(ehRegistro);
    const nextCursor = textoDe(corpo.nextCursor);
    const consultas = Math.max(1, registros.length);
    this.#consultasCacheEstimadas += consultas;
    return {
      pagina: {
        total: numeroDe(corpo.total) ?? registros.length,
        ...(nextCursor !== undefined ? { nextCursor } : {}),
        registros,
      },
      consultas,
    };
  }

  /** Respeita o ritmo de 5 requisições por segundo antes de cada chamada. */
  async #esperarRitmo(): Promise<void> {
    const agora = this.#agora();
    const espera = this.#ultimaRequisicaoEm + this.#intervaloMs - agora;
    if (espera > 0) await this.#dormir(espera);
    this.#ultimaRequisicaoEm = this.#agora();
  }

  async #pedirJson(url: string): Promise<unknown> {
    await this.#esperarRitmo();
    this.#requisicoes += 1;
    let resposta: Response;
    try {
      resposta = await this.#buscar(url, {
        method: 'GET',
        headers: {
          Authorization: this.#chaveApi,
          Accept: 'application/json',
          'Accept-Language': 'pt-BR',
        },
      });
    } catch (causa) {
      throw new ErroCnpja('Falha de rede ao falar com o CNPJá.', { causa });
    }
    const texto = await resposta.text();
    let corpo: unknown;
    try {
      corpo = texto.length > 0 ? (JSON.parse(texto) as unknown) : undefined;
    } catch {
      corpo = undefined;
    }
    if (!resposta.ok) {
      const codigo = ehRegistro(corpo) ? textoDe(corpo.code) : undefined;
      const mensagem = ehRegistro(corpo) ? textoDe(corpo.message) : undefined;
      if (resposta.status === 402) throw new ErroCotaCnpjaEsgotada(codigo);
      throw new ErroCnpja(
        mensagem ?? `O CNPJá respondeu HTTP ${resposta.status}.`,
        codigo !== undefined ? { status: resposta.status, codigo } : { status: resposta.status },
      );
    }
    return corpo;
  }
}

/** Lê a configuração das variáveis de ambiente usadas pelo painel. */
export function configuracaoCnpjaDeAmbiente(
  ambiente: Readonly<Record<string, string | undefined>>,
): { chaveApi: string } {
  return { chaveApi: ambiente.CNPJA_API_KEY ?? '' };
}

export function criarClienteCnpja(config: ConfiguracaoCnpja): ClienteCnpja {
  return new ClienteCnpja(config);
}
