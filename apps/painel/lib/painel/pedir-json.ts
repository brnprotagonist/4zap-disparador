/**
 * Cliente HTTP único do painel para chamadas a /api. Quando a sessão expirou,
 * o middleware responde com o HTML do login (redirecionado ou 200); aqui isso
 * vira SessaoExpirada e o navegador vai para /login?next=<caminho atual>.
 */

export type MetodoPedido = 'GET' | 'POST' | 'PUT';

export interface OpcoesPedido {
  method?: MetodoPedido;
  signal?: AbortSignal;
  /** Mensagem quando a resposta não trouxe `erro` nem `erros[]`. */
  erroPadrao?: string | ((status: number) => string);
}

export class SessaoExpirada extends Error {
  constructor() {
    super('Sua sessão expirou. Entre de novo.');
    this.name = 'SessaoExpirada';
  }
}

export class ErroPedido extends Error {
  readonly erros: string[];

  constructor(mensagem: string, erros: string[] = []) {
    super(mensagem);
    this.name = 'ErroPedido';
    this.erros = erros;
  }
}

function ehJson(resposta: Response): boolean {
  const tipo = resposta.headers.get('content-type') ?? '';
  return tipo.toLowerCase().includes('json');
}

function foiParaLogin(resposta: Response): boolean {
  if (!resposta.redirected) return false;
  try {
    const base = typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
    return new URL(resposta.url, base).pathname.startsWith('/login');
  } catch {
    return false;
  }
}

function enviarParaLogin(): void {
  if (typeof window === 'undefined') return;
  const atual = `${window.location.pathname}${window.location.search}`;
  if (window.location.pathname === '/login') return;
  window.location.assign(`/login?next=${encodeURIComponent(atual)}`);
}

function sessaoExpirada(): SessaoExpirada {
  enviarParaLogin();
  return new SessaoExpirada();
}

function mensagemPadrao(opcoes: OpcoesPedido, status: number): string {
  if (typeof opcoes.erroPadrao === 'function') return opcoes.erroPadrao(status);
  if (typeof opcoes.erroPadrao === 'string') return opcoes.erroPadrao;
  return `Não foi possível concluir (HTTP ${status}).`;
}

export async function pedirJson(
  url: string,
  corpo?: unknown,
  opcoes: OpcoesPedido = {},
): Promise<Record<string, unknown>> {
  const method = opcoes.method ?? (corpo === undefined ? 'GET' : 'POST');
  let resposta: Response;
  try {
    resposta = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
      ...(opcoes.signal ? { signal: opcoes.signal } : {}),
    });
  } catch (falha) {
    if (falha instanceof DOMException && falha.name === 'AbortError') throw falha;
    throw new Error('Não foi possível falar com o servidor. Tente de novo.', { cause: falha });
  }

  // Um 504 da hospedagem também vem em HTML, e nele a sessão continua válida.
  if (foiParaLogin(resposta) || (resposta.ok && !ehJson(resposta))) {
    throw sessaoExpirada();
  }
  if (!ehJson(resposta)) throw new ErroPedido(mensagemPadrao(opcoes, resposta.status), []);

  let dados: Record<string, unknown>;
  try {
    const texto = await resposta.text();
    const bruto: unknown = texto.length > 0 ? JSON.parse(texto) : {};
    if (typeof bruto !== 'object' || bruto === null || Array.isArray(bruto)) {
      throw new Error('JSON inesperado.');
    }
    dados = bruto as Record<string, unknown>;
  } catch {
    throw sessaoExpirada();
  }

  if (!resposta.ok) {
    const erros = Array.isArray(dados.erros)
      ? dados.erros.filter((item): item is string => typeof item === 'string')
      : [];
    const mensagem =
      typeof dados.erro === 'string' && dados.erro.length > 0
        ? dados.erro
        : (erros[0] ?? mensagemPadrao(opcoes, resposta.status));
    throw new ErroPedido(mensagem, erros);
  }
  return dados;
}
