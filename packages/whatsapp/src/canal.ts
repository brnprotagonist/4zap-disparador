/**
 * Tipos próprios do 4zap para o canal de WhatsApp.
 *
 * Usa o vocabulário de CONTEXT.md (Modelo, Balão, Envio, Resposta,
 * Qualidade, Modo sandbox). Nenhum tipo da Kapso ou da Meta vaza daqui:
 * a implementação Kapso traduz tudo para estes tipos.
 */

/** Qualidade que a Meta dá ao Número (e a cada Modelo). */
export type Qualidade = 'verde' | 'amarela' | 'vermelha' | 'desconhecida';

/** Categoria aprovada pela Meta para um Modelo. */
export type CategoriaModelo = 'marketing' | 'utilidade' | 'autenticacao' | 'desconhecida';

/** Estado de revisão de um Modelo na Meta. */
export type StatusModelo = 'pendente' | 'aprovado' | 'reprovado' | 'desconhecido';

/** Estado de um Envio no canal. */
export type StatusEnvio = 'enviado' | 'entregue' | 'lido' | 'falhou' | 'naoEnviado';

/** Modo de operação lido de KAPSO_MODO. */
export type ModoCanal = 'sandbox' | 'producao';

/** Um Balão de Modelo: foto no topo e texto na legenda, com variáveis. */
export interface BalaoModelo {
  nomeModelo: string;
  idioma: string;
  /** URL pública da foto do cabeçalho. Omitido quando o Modelo não tem imagem. */
  imagemUrl?: string;
  /** Valores das variáveis do corpo, na ordem ({{1}}, {{2}}, ...). */
  variaveis: string[];
}

/** Resultado de um Envio aceito pelo canal. */
export interface ResultadoEnvio {
  idMensagem: string;
  destino: string;
  chaveIdempotencia: string;
}

/** Modelo lido do canal, com o status e a categoria aprovada. */
export interface InfoModelo {
  id: string;
  nome: string;
  idioma: string;
  status: StatusModelo;
  categoria: CategoriaModelo;
  qualidade: Qualidade;
}

/** Dados para pedir a criação de um Modelo. */
export interface NovoModelo {
  nome: string;
  categoria: Exclude<CategoriaModelo, 'desconhecida'>;
  idioma: string;
  /** Texto do corpo, com variáveis posicionais ({{1}}, {{2}}, ...). */
  corpo: string;
  /** Exemplo da foto do cabeçalho (obrigatório quando o Modelo tem imagem). */
  imagemExemplo?: string;
  /** Valores de exemplo das variáveis, na ordem, para a revisão da Meta. */
  exemplosVariaveis?: string[];
}

/** Qualidade e limite do Número. */
export interface InfoNumero {
  qualidade: Qualidade;
  /** Tier da Meta (TIER_250, TIER_1K, ...). */
  limiteTier: string;
  /** Empresas diferentes alcançáveis em 24h. `null` quando ilimitado ou desconhecido. */
  limiteEmpresas24h: number | null;
}

/** Uso do mês no provedor (soma de enviadas e recebidas faturáveis). */
export interface UsoPeriodo {
  inicio: string;
  fim: string;
  moeda: string;
  mensagensFaturaveis: number;
  custoMicroUnidade: number;
}

/**
 * Interface do canal de WhatsApp. A implementação atual usa a Kapso;
 * uma implementação futura pode chamar a Meta direto (Cloud API)
 * sem mudar quem usa esta interface.
 */
export interface CanalWhatsApp {
  /** Envia um Balão de Modelo aprovado. Primeiro contato sempre usa Modelo. */
  enviarModelo(entrada: {
    chaveIdempotencia: string;
    destino: string;
    balao: BalaoModelo;
  }): Promise<ResultadoEnvio>;

  /**
   * Envia texto livre. Só existe no Modo sandbox (demo); o painel
   * nunca envia texto livre em produção.
   */
  enviarTextoLivre(entrada: {
    chaveIdempotencia: string;
    destino: string;
    texto: string;
  }): Promise<ResultadoEnvio>;

  /** Envia imagem livre com legenda. Também só no Modo sandbox. */
  enviarImagemLivre(entrada: {
    chaveIdempotencia: string;
    destino: string;
    imagemUrl: string;
    legenda?: string;
  }): Promise<ResultadoEnvio>;

  /** Cria um Modelo e devolve o id pendente de aprovação. */
  criarModelo(modelo: NovoModelo): Promise<{ id: string; status: StatusModelo }>;

  /** Lê o status do Modelo e a categoria que a Meta aprovou. */
  lerModelo(nome: string): Promise<InfoModelo>;

  /** Lê a qualidade e o limite do Número. */
  lerQualidadeNumero(): Promise<InfoNumero>;

  /** Lê o uso do mês (para avisar antes de passar do limite). */
  lerUsoMes(entrada: { inicio: string; fim: string }): Promise<UsoPeriodo>;
}
