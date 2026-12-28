/**
 * Tipos da aba Campanhas e da fila (CONTEXT.md: Campanha, Envio).
 * Os status de envio entregue/lido/respondida serão gravados pelo
 * webhook (tarefa #9); aqui eles já existem para a fila e a tela.
 * `incerto`: o envio pode ter saído (falha ambígua depois do POST) e
 * não é reenviado; alguém confere pelo webhook ou à mão.
 */

export type StatusCampanha = 'ativa' | 'pausada' | 'parada' | 'cancelada' | 'concluida';

export type StatusEnvio =
  | 'na_fila'
  | 'enviando'
  | 'enviada'
  | 'entregue'
  | 'lida'
  | 'respondida'
  | 'falhou'
  | 'incerto'
  | 'cancelada';

export const ROTULOS_STATUS_ENVIO: Readonly<Record<StatusEnvio, string>> = {
  na_fila: 'Na fila',
  enviando: 'Enviando',
  enviada: 'Enviada',
  entregue: 'Entregue',
  lida: 'Lida',
  respondida: 'Respondida',
  falhou: 'Falhou',
  incerto: 'Incerto (conferir)',
  cancelada: 'Cancelada',
};

export const ROTULOS_STATUS_CAMPANHA: Readonly<Record<StatusCampanha, string>> = {
  ativa: 'Ativa',
  pausada: 'Pausada',
  parada: 'Parada (qualidade vermelha)',
  cancelada: 'Cancelada',
  concluida: 'Concluída',
};

export interface EnvioGuardado {
  id: string;
  telefoneE164: string;
  razaoSocial: string;
  agendadoPara: string;
  status: StatusEnvio;
  tentativas: number;
  ultimoErro: string | null;
  enviadoEm: string | null;
}

export interface CampanhaGuardada {
  id: string;
  nome: string;
  listaId: string;
  modeloId: string;
  nomeModelo: string;
  /** Nome do Modelo (rótulo "Mensagem" na tela nova). */
  mensagem: string;
  /** Nome da Lista (rótulo "Operação" na tela nova). */
  lista: string;
  categoria: 'marketing' | 'utilidade';
  quantidade: number;
  dias: number;
  empresasPorDia: number;
  baloes: number[];
  status: StatusCampanha;
  /** Motivo da pausa ou parada automática (qualidade, erros 131048/131049). */
  avisoPausa: string | null;
  criadoEm: string;
  /** Contagem de envios por status (para a tela e o resumo da campanha). */
  enviosPorStatus: Partial<Record<StatusEnvio, number>>;
  /** Envios que saíram: enviada, entregue, lida ou respondida. */
  enviadas: number;
  /** Envios entregue, lida ou respondida. */
  entregues: number;
  /** Envios lida ou respondida. */
  lidas: number;
  /** Envios distintos com ao menos uma Resposta ou status respondida. */
  respostas: number;
  falhas: number;
  naFila: number;
  incertos: number;
  /** Primeiro e último dia de `agendado_para` em Brasília; null sem Envios. */
  primeiroDia: string | null;
  ultimoDia: string | null;
}

/** Opção de lista para o formulário (resumo da aba Listas). */
export interface OpcaoLista {
  id: string;
  nome: string;
  quantidadeEmpresas: number;
}

/** Opção de modelo para o formulário, com os balões que têm modelo aprovado. */
export interface OpcaoModelo {
  id: string;
  nome: string;
  categoria: 'marketing' | 'utilidade';
  categoriaAprovada: string | null;
  status: string;
  simulado: boolean;
  /** Balões que podem ser escolhidos: só os com modelo aprovado próprio. */
  baloesAprovados: number[];
  temBalao2: boolean;
  temBalao3: boolean;
}

/** Uso da Kapso no mês, para mostrar antes de confirmar o disparo. */
export interface UsoKapsoMes {
  mensagensFaturaveis: number;
  limite: number;
  /** Verdadeiro no Modo sandbox: nenhuma leitura real foi feita. */
  simulado: boolean;
}
