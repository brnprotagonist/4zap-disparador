/**
 * Converte a frase do público em filtros da Busca de empresas com o
 * DeepSeek pelo OpenCode Go (OpenAI-compatible, `chat/completions`).
 *
 * Regras do plano econômico (AGENTS.md): cabeçalho `x-opencode-session`
 * em toda chamada, raciocínio desligado (`thinking: { type: 'disabled' }`,
 * parâmetro do DeepSeek), limite pequeno de tokens de saída e teto de
 * custo por chamada calculado dos tokens de uso da resposta. Os preços
 * abaixo são os de pico do OpenCode Go para o deepseek-v4.1-flash
 * (US$ 0,30 por milhão de entrada e US$ 1,20 por milhão de saída; fora
 * do pico vale metade), usados como estimativa conservadora.
 * Fonte: https://opencode.ai/docs/console/go (consultado em 2026-12-14).
 */

import { corrigirCnaesSugeridos } from './cnae-oficial.js';
import { ErroIaFiltros } from './erros.js';
import { tabelaDeRamosComuns } from './ramos-comuns.js';
import type { SituacaoEmpresa } from './cnpja.js';
import type { FuncaoFetch } from './cnpja.js';

export const MODELO_IA_FILTROS = 'deepseek-v4.1-flash';
export const BASE_URL_IA_FILTROS = 'https://opencode.ai/zen/go/v1';
export const MAX_TOKENS_SAIDA_IA_FILTROS = 300;
/** Teto de custo por chamada, em dólares (estimativa pelos tokens de uso). */
export const TETO_CUSTO_CHAMADA_USD = 0.001;
/** Preços de pico por milhão de tokens (US$), para estimar o custo. */
export const PRECO_ENTRADA_POR_MILHAO_USD = 0.3;
export const PRECO_SAIDA_POR_MILHAO_USD = 1.2;

export const UFS_BRASIL: readonly string[] = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
];

const PROMPT_SISTEMA = [
  'Você converte a descrição do público de uma busca de empresas em filtros.',
  'Responda somente com JSON, sem texto antes ou depois, neste formato:',
  '{"cnaes":[{"codigo":"7 dígitos","descricao":"descrição do CNAE"}],',
  '"cidades":[{"nome":"nome da cidade","uf":"UF de 2 letras"}],',
  '"situacoes":["ativa"]}',
  'Use códigos CNAE reais de 7 dígitos, os mais específicos para o público.',
  'Se o ramo pedido está na tabela abaixo, liste só o código dele, com o nome da tabela.',
  'Não acrescente ramos parecidos que a pessoa não pediu.',
  'Se a frase pede quem compra ou usa um produto, liste de 3 a 6 ramos da tabela que usam o produto, e não quem o fabrica ou vende.',
  'Nas cidades, use o nome oficial e a UF. Se a frase não disser cidade, liste vazia.',
  'Em situacoes, use apenas: ativa, suspensa, inapta, baixada, nula.',
  'Se a frase não disser a situação, use ["ativa"].',
  `Tabela:\n${tabelaDeRamosComuns()}`,
].join('\n');

export interface CnaeSugerido {
  codigo: string;
  descricao: string;
}

export interface CidadeSugerida {
  nome: string;
  uf: string;
}

export interface FiltrosDaFrase {
  cnaes: CnaeSugerido[];
  cidades: CidadeSugerida[];
  situacoes: SituacaoEmpresa[];
}

export interface ResultadoConversaoFrase {
  filtros: FiltrosDaFrase;
  tokensEntrada: number;
  tokensSaida: number;
  /** Custo estimado da chamada (preço de pico), em dólares. */
  custoEstimadoUsd: number;
}

export interface ConfiguracaoIaFiltros {
  chaveApi: string;
  /** Valor do cabeçalho x-opencode-session; padrão: um UUID por chamada. */
  sessao?: string;
  buscar?: FuncaoFetch;
  baseUrl?: string;
  modelo?: string;
  maxTokensSaida?: number;
  tetoCustoUsd?: number;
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

/** Estimativa conservadora (preço de pico) do custo de uma chamada. */
export function estimarCustoChamadaUsd(tokensEntrada: number, tokensSaida: number): number {
  return (
    (tokensEntrada * PRECO_ENTRADA_POR_MILHAO_USD + tokensSaida * PRECO_SAIDA_POR_MILHAO_USD) /
    1_000_000
  );
}

const SITUACOES_VALIDAS: readonly SituacaoEmpresa[] = [
  'ativa',
  'suspensa',
  'inapta',
  'baixada',
  'nula',
];

/** Valida e normaliza o JSON devolvido pela IA para FiltrosDaFrase. */
export function validarFiltrosDaFrase(bruto: unknown): FiltrosDaFrase {
  if (!ehRegistro(bruto)) {
    throw new ErroIaFiltros('A IA não devolveu os filtros no formato esperado.');
  }
  const sugeridos: CnaeSugerido[] = [];
  if (Array.isArray(bruto.cnaes)) {
    for (const item of bruto.cnaes) {
      if (!ehRegistro(item)) continue;
      const codigo = textoDe(item.codigo)?.replace(/\D/g, '') ?? '';
      if (!/^\d{7}$/.test(codigo)) continue;
      sugeridos.push({ codigo, descricao: textoDe(item.descricao) ?? '' });
    }
  }
  const cnaes = corrigirCnaesSugeridos(sugeridos);
  const cidades: CidadeSugerida[] = [];
  if (Array.isArray(bruto.cidades)) {
    for (const item of bruto.cidades) {
      if (!ehRegistro(item)) continue;
      const nome = textoDe(item.nome)?.trim();
      const uf = textoDe(item.uf)?.trim().toUpperCase() ?? '';
      if (nome === undefined || !UFS_BRASIL.includes(uf)) continue;
      cidades.push({ nome, uf });
    }
  }
  const situacoes: SituacaoEmpresa[] = [];
  if (Array.isArray(bruto.situacoes)) {
    for (const item of bruto.situacoes) {
      if (typeof item === 'string' && SITUACOES_VALIDAS.includes(item as SituacaoEmpresa)) {
        const situacao = item as SituacaoEmpresa;
        if (!situacoes.includes(situacao)) situacoes.push(situacao);
      }
    }
  }
  if (cnaes.length === 0) {
    throw new ErroIaFiltros('A IA não sugeriu nenhuma atividade (CNAE) válida para a frase.');
  }
  return { cnaes, cidades, situacoes: situacoes.length > 0 ? situacoes : ['ativa'] };
}

/** Extrai o JSON da resposta da IA (aceita bloco ```json``` e texto ao redor). */
export function extrairJsonDaRespostaIa(conteudo: string): unknown {
  const limpo = conteudo
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(limpo) as unknown;
  } catch {
    const inicio = limpo.indexOf('{');
    const fim = limpo.lastIndexOf('}');
    if (inicio >= 0 && fim > inicio) {
      try {
        return JSON.parse(limpo.slice(inicio, fim + 1)) as unknown;
      } catch {
        // cai no erro abaixo
      }
    }
    throw new ErroIaFiltros('A IA respondeu fora do formato JSON esperado.');
  }
}

export class ClienteIaFiltros {
  readonly #chaveApi: string;
  readonly #sessao: string | undefined;
  readonly #buscar: FuncaoFetch;
  readonly #baseUrl: string;
  readonly #modelo: string;
  readonly #maxTokensSaida: number;
  readonly #tetoCustoUsd: number;

  constructor(config: ConfiguracaoIaFiltros) {
    if (config.chaveApi.trim().length === 0) {
      throw new ErroIaFiltros('Configuração da IA sem chave (OPENCODE_GO_API_KEY).');
    }
    this.#chaveApi = config.chaveApi;
    const sessao = config.sessao;
    this.#sessao = sessao;
    this.#buscar = config.buscar ?? ((url, init) => fetch(url, init));
    this.#baseUrl = (config.baseUrl ?? BASE_URL_IA_FILTROS).replace(/\/+$/, '');
    this.#modelo = config.modelo ?? MODELO_IA_FILTROS;
    this.#maxTokensSaida = config.maxTokensSaida ?? MAX_TOKENS_SAIDA_IA_FILTROS;
    this.#tetoCustoUsd = config.tetoCustoUsd ?? TETO_CUSTO_CHAMADA_USD;
  }

  static criar(config: ConfiguracaoIaFiltros): ClienteIaFiltros {
    return new ClienteIaFiltros(config);
  }

  /** Converte uma frase do público em CNAEs, cidades e situações. */
  async converter(frase: string): Promise<ResultadoConversaoFrase> {
    const texto = frase.trim();
    if (texto.length === 0) {
      throw new ErroIaFiltros('Descreva o público numa frase para converter em filtros.');
    }
    const sessao = this.#sessao ?? crypto.randomUUID();
    let resposta: Response;
    try {
      resposta = await this.#buscar(`${this.#baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.#chaveApi}`,
          'x-opencode-session': sessao,
        },
        body: JSON.stringify({
          model: this.#modelo,
          temperature: 0,
          max_tokens: this.#maxTokensSaida,
          thinking: { type: 'disabled' },
          messages: [
            { role: 'system', content: PROMPT_SISTEMA },
            { role: 'user', content: texto },
          ],
        }),
      });
    } catch (causa) {
      throw new ErroIaFiltros('Falha de rede ao falar com a IA.', { causa });
    }
    const corpoTexto = await resposta.text();
    let corpo: unknown;
    try {
      corpo = corpoTexto.length > 0 ? (JSON.parse(corpoTexto) as unknown) : undefined;
    } catch {
      corpo = undefined;
    }
    if (!resposta.ok) {
      const mensagem =
        ehRegistro(corpo) && ehRegistro(corpo.error) ? textoDe(corpo.error.message) : undefined;
      throw new ErroIaFiltros(
        mensagem ?? `A IA respondeu HTTP ${resposta.status} ao converter a frase.`,
      );
    }
    if (!ehRegistro(corpo) || !Array.isArray(corpo.choices) || corpo.choices.length === 0) {
      throw new ErroIaFiltros('A IA não devolveu resposta para converter a frase.');
    }
    const primeira = corpo.choices[0];
    const mensagem =
      ehRegistro(primeira) && ehRegistro(primeira.message) ? primeira.message : undefined;
    const conteudo = mensagem ? textoDe(mensagem.content) : undefined;
    if (conteudo === undefined) {
      throw new ErroIaFiltros('A IA devolveu resposta sem texto para converter a frase.');
    }
    const uso = ehRegistro(corpo.usage) ? corpo.usage : undefined;
    const tokensEntrada = uso ? (numeroDe(uso.prompt_tokens) ?? 0) : 0;
    const tokensSaida = uso ? (numeroDe(uso.completion_tokens) ?? 0) : 0;
    const custoEstimadoUsd = estimarCustoChamadaUsd(tokensEntrada, tokensSaida);
    if (custoEstimadoUsd > this.#tetoCustoUsd) {
      throw new ErroIaFiltros(
        `Custo estimado da chamada (US$ ${custoEstimadoUsd.toFixed(6)}) acima do teto de US$ ${this.#tetoCustoUsd}.`,
      );
    }
    return {
      filtros: validarFiltrosDaFrase(extrairJsonDaRespostaIa(conteudo)),
      tokensEntrada,
      tokensSaida,
      custoEstimadoUsd,
    };
  }
}

/** Lê a configuração das variáveis de ambiente usadas pelo painel. */
export function configuracaoIaDeAmbiente(ambiente: Readonly<Record<string, string | undefined>>): {
  chaveApi: string;
} {
  return { chaveApi: ambiente.OPENCODE_GO_API_KEY ?? '' };
}

export function criarClienteIaFiltros(config: ConfiguracaoIaFiltros): ClienteIaFiltros {
  return new ClienteIaFiltros(config);
}
