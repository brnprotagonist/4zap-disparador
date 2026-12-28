/**
 * Classificador barato das Respostas: marca cada mensagem recebida como
 * "sair", "parar", "não tenho interesse" ou "outro" com o DeepSeek pelo
 * OpenCode Go. Rótulo de saída põe o contato em "não aceitou contato"
 * sem nenhuma mensagem de volta (o painel nunca responde texto livre).
 *
 * Mesmo plano econômico da Busca de empresas (packages/empresas):
 * cabeçalho `x-opencode-session` em toda chamada, raciocínio desligado
 * (`thinking: { type: 'disabled' }`), limite pequeno de saída e teto de
 * custo por chamada. O custo volta no campo `opencode.list_cost` da
 * resposta; sem ele, vale a estimativa pelos tokens de uso a preço de
 * pico (US$ 0,30/1M de entrada e US$ 1,20/1M de saída).
 *
 * Custo estimado por chamada: prompt curto (~150 tokens de entrada) e
 * resposta de poucas palavras (~15 tokens de saída) ≈ US$ 0,00007 em
 * horário de pico, metade fora dele; o teto aplicado é US$ 0,001.
 * Fonte dos preços: https://opencode.ai/docs/console/go (2026-12-14).
 */

export const MODELO_CLASSIFICADOR = 'deepseek-v4.1-flash';
export const BASE_URL_CLASSIFICADOR = 'https://opencode.ai/zen/go/v1';
export const MAX_TOKENS_SAIDA_CLASSIFICADOR = 50;
/** Teto de custo por chamada, em dólares. */
export const TETO_CUSTO_CLASSIFICADOR_USD = 0.001;
/** Tempo máximo da chamada: IA lenta não segura o webhook. */
export const TEMPO_LIMITE_CLASSIFICADOR_MS = 5000;
/** Só o começo da Resposta vai para a IA. */
export const MAX_CARACTERES_ENTRADA_CLASSIFICADOR = 500;
/** Preços de pico por milhão de tokens (US$), para estimar o custo. */
export const PRECO_ENTRADA_POR_MILHAO_USD = 0.3;
export const PRECO_SAIDA_POR_MILHAO_USD = 1.2;

const PROMPT_SISTEMA = [
  'Você lê a resposta de uma empresa a uma mensagem de marketing no WhatsApp.',
  'A pessoa quer parar de receber mensagens quando diz "sair", "parar",',
  '"não tenho interesse" ou algo parecido (ex.: "não quero mais", "pare de mandar").',
  'Responda somente com JSON, sem texto antes ou depois, neste formato:',
  '{"rotulo":"sair"}',
  'O rotulo deve ser exatamente um de: sair, parar, nao_tenho_interesse, outro.',
  'Use sair/parar/nao_tenho_interesse só quando a mensagem pede para parar',
  'de receber mensagens; qualquer outra coisa (pergunta, interesse, saudação) é outro.',
].join('\n');

/** Rótulos possíveis da classificação (forma guardada no banco). */
export type RotuloResposta = 'sair' | 'parar' | 'nao_tenho_interesse' | 'outro';

/** Como o rótulo aparece no painel, legível para o cliente. */
export const ROTULOS_RESPOSTA: Readonly<Record<RotuloResposta, string>> = {
  sair: 'Sair',
  parar: 'Parar',
  nao_tenho_interesse: 'Não tenho interesse',
  outro: 'Outro',
};

/** Verdadeiro quando o rótulo é pedido de saída (vai para "não aceitou contato"). */
export function ehRotuloOptOut(rotulo: RotuloResposta): boolean {
  return rotulo !== 'outro';
}

export interface ResultadoClassificacao {
  rotulo: RotuloResposta;
  tokensEntrada: number;
  tokensSaida: number;
  /** Custo da chamada: `opencode.list_cost` quando veio, senão a estimativa. */
  custoUsd: number;
}

export interface ConfiguracaoClassificador {
  chaveApi: string;
  /** Valor do cabeçalho x-opencode-session; padrão: um UUID por chamada. */
  sessao?: string;
  buscar?: (url: string, init?: RequestInit) => Promise<Response>;
  baseUrl?: string;
  modelo?: string;
  maxTokensSaida?: number;
  tetoCustoUsd?: number;
  tempoLimiteMs?: number;
}

export class ErroClassificadorResposta extends Error {
  constructor(mensagem: string, opcoes?: { causa?: unknown }) {
    super(mensagem, opcoes?.causa !== undefined ? { cause: opcoes.causa } : undefined);
    this.name = 'ErroClassificadorResposta';
  }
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
export function estimarCustoClassificadorUsd(tokensEntrada: number, tokensSaida: number): number {
  return (
    (tokensEntrada * PRECO_ENTRADA_POR_MILHAO_USD + tokensSaida * PRECO_SAIDA_POR_MILHAO_USD) /
    1_000_000
  );
}

/** Custo devolvido pelo OpenCode Go (`opencode.list_cost`), quando presente. */
export function custoDeListCost(corpo: unknown): number | undefined {
  if (!ehRegistro(corpo)) return undefined;
  const direto = numeroDe(corpo['opencode.list_cost']) ?? numeroDe(corpo.opencode_list_cost);
  if (direto !== undefined) return direto;
  const opencode = ehRegistro(corpo.opencode) ? corpo.opencode : undefined;
  return opencode ? numeroDe(opencode.list_cost) : undefined;
}

function normalizarRotulo(bruto: unknown): RotuloResposta {
  const texto = (typeof bruto === 'string' ? bruto : '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
  if (texto === 'sair' || texto === 'parar') return texto;
  if (texto === 'nao_tenho_interesse' || texto === 'nao tenho interesse') {
    return 'nao_tenho_interesse';
  }
  return 'outro';
}

/** Valida e normaliza o JSON devolvido pela IA para um rótulo. */
export function validarRotuloResposta(bruto: unknown): RotuloResposta {
  if (typeof bruto === 'string') return normalizarRotulo(bruto);
  if (ehRegistro(bruto)) {
    return normalizarRotulo(bruto.rotulo ?? bruto.classificacao ?? bruto.label);
  }
  throw new ErroClassificadorResposta('A IA não devolveu o rótulo no formato esperado.');
}

/** Extrai o JSON da resposta da IA (aceita bloco ```json``` e texto ao redor). */
export function extrairJsonDaRespostaClassificador(conteudo: string): unknown {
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
    throw new ErroClassificadorResposta('A IA respondeu fora do formato JSON esperado.');
  }
}

/**
 * Classifica uma Resposta. Texto vazio vira "outro" sem chamada.
 * Só os primeiros 500 caracteres vão para a IA, e a chamada desiste em
 * 5 s. O custo devolvido (list_cost ou estimativa) acima do teto aborta.
 */
export async function classificarResposta(
  texto: string,
  config: ConfiguracaoClassificador,
): Promise<ResultadoClassificacao> {
  const limpo = texto.trim().slice(0, MAX_CARACTERES_ENTRADA_CLASSIFICADOR);
  if (limpo.length === 0) {
    return { rotulo: 'outro', tokensEntrada: 0, tokensSaida: 0, custoUsd: 0 };
  }
  if (config.chaveApi.trim().length === 0) {
    throw new ErroClassificadorResposta('Configuração da IA sem chave (OPENCODE_GO_API_KEY).');
  }
  const buscar = config.buscar ?? ((url, init) => fetch(url, init));
  const baseUrl = (config.baseUrl ?? BASE_URL_CLASSIFICADOR).replace(/\/+$/, '');
  const modelo = config.modelo ?? MODELO_CLASSIFICADOR;
  const maxTokensSaida = config.maxTokensSaida ?? MAX_TOKENS_SAIDA_CLASSIFICADOR;
  const tetoCustoUsd = config.tetoCustoUsd ?? TETO_CUSTO_CLASSIFICADOR_USD;
  const sessao = config.sessao ?? crypto.randomUUID();
  const sinal = AbortSignal.timeout(config.tempoLimiteMs ?? TEMPO_LIMITE_CLASSIFICADOR_MS);

  let resposta: Response;
  try {
    resposta = await buscar(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.chaveApi}`,
        'x-opencode-session': sessao,
      },
      signal: sinal,
      body: JSON.stringify({
        model: modelo,
        temperature: 0,
        max_tokens: maxTokensSaida,
        thinking: { type: 'disabled' },
        messages: [
          { role: 'system', content: PROMPT_SISTEMA },
          { role: 'user', content: limpo },
        ],
      }),
    });
  } catch (causa) {
    throw new ErroClassificadorResposta('Falha de rede ao falar com a IA.', { causa });
  }

  let corpoTexto: string;
  try {
    corpoTexto = await resposta.text();
  } catch (causa) {
    throw new ErroClassificadorResposta('A IA não terminou a resposta a tempo.', { causa });
  }
  let corpo: unknown;
  try {
    corpo = corpoTexto.length > 0 ? (JSON.parse(corpoTexto) as unknown) : undefined;
  } catch {
    corpo = undefined;
  }
  if (!resposta.ok) {
    const mensagem =
      ehRegistro(corpo) && ehRegistro(corpo.error) ? textoDe(corpo.error.message) : undefined;
    throw new ErroClassificadorResposta(
      mensagem ?? `A IA respondeu HTTP ${resposta.status} ao classificar a resposta.`,
    );
  }
  if (!ehRegistro(corpo) || !Array.isArray(corpo.choices) || corpo.choices.length === 0) {
    throw new ErroClassificadorResposta('A IA não devolveu resposta para classificar.');
  }
  const primeira = corpo.choices[0];
  const mensagem =
    ehRegistro(primeira) && ehRegistro(primeira.message) ? primeira.message : undefined;
  const conteudo = mensagem ? textoDe(mensagem.content) : undefined;
  if (conteudo === undefined) {
    throw new ErroClassificadorResposta('A IA devolveu resposta sem texto para classificar.');
  }

  const uso = ehRegistro(corpo.usage) ? corpo.usage : undefined;
  const tokensEntrada = uso ? (numeroDe(uso.prompt_tokens) ?? 0) : 0;
  const tokensSaida = uso ? (numeroDe(uso.completion_tokens) ?? 0) : 0;
  const custoUsd =
    custoDeListCost(corpo) ?? estimarCustoClassificadorUsd(tokensEntrada, tokensSaida);
  if (custoUsd > tetoCustoUsd) {
    throw new ErroClassificadorResposta(
      `Custo da chamada (US$ ${custoUsd.toFixed(6)}) acima do teto de US$ ${tetoCustoUsd}.`,
    );
  }
  return {
    rotulo: validarRotuloResposta(extrairJsonDaRespostaClassificador(conteudo)),
    tokensEntrada,
    tokensSaida,
    custoUsd,
  };
}
