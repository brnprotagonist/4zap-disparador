/**
 * Erros próprios do canal de WhatsApp.
 *
 * Os códigos numéricos vêm da Meta (via Kapso). Aqui eles viram tipos
 * do 4zap, com significado curto em português. 131048 e 131049 são
 * sinais de "pausar campanha" (regra de produto): a Campanha pausa
 * sozinha quando um Envio volta com um deles. 132015 e 132016 dizem que
 * o Modelo foi pausado ou desativado na Meta: o Modelo deixa de valer até
 * a releitura, e o Envio gasta uma tentativa (volta para a fila ou, no
 * teto de tentativas, vira falhou).
 */

/** Códigos de erro da Meta mapeados pelo 4zap. */
export const CODIGOS_ERRO_MAPEADOS = [131026, 131048, 131049, 131050, 132015, 132016] as const;

export type CodigoErroMapeado = (typeof CODIGOS_ERRO_MAPEADOS)[number];

/** Significado de um código mapeado, já traduzido para o painel. */
export interface InfoErroMapeado {
  codigo: CodigoErroMapeado;
  /** Significado curto em português. */
  significado: string;
  /** Verdadeiro quando a Campanha deve pausar (131048 e 131049). */
  pausarCampanha: boolean;
}

const ERROS_MAPEADOS: Readonly<Record<CodigoErroMapeado, InfoErroMapeado>> = {
  131026: {
    codigo: 131026,
    significado: 'O número não tem WhatsApp. Sai da lista; a Meta não cobra.',
    pausarCampanha: false,
  },
  131048: {
    codigo: 131048,
    significado: 'Limite de mensagens da Meta atingido por excesso de envios. Pausar a campanha.',
    pausarCampanha: true,
  },
  131049: {
    codigo: 131049,
    significado: 'Limite de mensagens de marketing para esta pessoa atingido. Pausar a campanha.',
    pausarCampanha: true,
  },
  131050: {
    codigo: 131050,
    significado:
      'A pessoa parou de receber mensagens de marketing desta empresa. Entra em Não aceitou contato.',
    pausarCampanha: false,
  },
  132015: {
    codigo: 132015,
    significado:
      'O Modelo está pausado na Meta. O envio gasta uma tentativa e espera o Modelo voltar a aprovado; no teto de tentativas, falha.',
    pausarCampanha: false,
  },
  132016: {
    codigo: 132016,
    significado:
      'O Modelo foi desativado na Meta. O envio gasta uma tentativa e espera o Modelo voltar a aprovado; no teto de tentativas, falha.',
    pausarCampanha: false,
  },
};

/** Devolve o significado próprio do código, ou `undefined` se ele não é mapeado. */
export function mapearCodigoErro(codigo: number): InfoErroMapeado | undefined {
  return (CODIGOS_ERRO_MAPEADOS as readonly number[]).includes(codigo)
    ? ERROS_MAPEADOS[codigo as CodigoErroMapeado]
    : undefined;
}

/** Erro base de qualquer falha do canal de WhatsApp. */
export class ErroCanalWhatsApp extends Error {
  /** Código numérico da Meta/Kapso, quando o provedor informou um. */
  readonly codigo?: number;
  /** Significado próprio quando o código é um dos mapeados. */
  readonly infoMapeada?: InfoErroMapeado;
  /** Verdadeiro quando a Campanha deve pausar (erros 131048 e 131049). */
  readonly pausarCampanha: boolean;

  constructor(mensagem: string, opcoes?: { codigo?: number; causa?: unknown }) {
    super(mensagem, opcoes?.causa === undefined ? undefined : { cause: opcoes.causa });
    this.name = new.target.name;
    if (opcoes?.codigo !== undefined) {
      this.codigo = opcoes.codigo;
      const info = mapearCodigoErro(opcoes.codigo);
      if (info !== undefined) this.infoMapeada = info;
    }
    this.pausarCampanha = this.infoMapeada?.pausarCampanha ?? false;
  }
}

/** 131026 — o destino não tem WhatsApp. */
export class ErroNumeroSemWhatsApp extends ErroCanalWhatsApp {
  constructor(mensagem = ERROS_MAPEADOS[131026].significado) {
    super(mensagem, { codigo: 131026 });
  }
}

/** 131048 — limite de mensagens da Meta. Sinal de pausar campanha. */
export class ErroLimiteDeEnvios extends ErroCanalWhatsApp {
  constructor(mensagem = ERROS_MAPEADOS[131048].significado) {
    super(mensagem, { codigo: 131048 });
  }
}

/** 131049 — limite de marketing por pessoa. Sinal de pausar campanha. */
export class ErroLimiteMarketingPorPessoa extends ErroCanalWhatsApp {
  constructor(mensagem = ERROS_MAPEADOS[131049].significado) {
    super(mensagem, { codigo: 131049 });
  }
}

/** 131050 — a pessoa parou de receber marketing desta empresa. */
export class ErroParouDeReceberMarketing extends ErroCanalWhatsApp {
  constructor(mensagem = ERROS_MAPEADOS[131050].significado) {
    super(mensagem, { codigo: 131050 });
  }
}

/** 132015 — o Modelo está pausado na Meta (Template is paused). */
export class ErroModeloPausado extends ErroCanalWhatsApp {
  constructor(mensagem = ERROS_MAPEADOS[132015].significado) {
    super(mensagem, { codigo: 132015 });
  }
}

/** 132016 — o Modelo foi desativado na Meta (Template is disabled). */
export class ErroModeloDesativado extends ErroCanalWhatsApp {
  constructor(mensagem = ERROS_MAPEADOS[132016].significado) {
    super(mensagem, { codigo: 132016 });
  }
}

/** Destino fora da lista de teste enquanto KAPSO_MODO=sandbox. Lançado antes da rede. */
export class ErroDestinoBloqueadoNoSandbox extends ErroCanalWhatsApp {
  constructor(destino: string) {
    super(
      `Modo sandbox: envio para ${destino} bloqueado. Só números de WHATSAPP_NUMEROS_TESTE podem receber.`,
    );
  }
}

/** Texto/imagem livre fora do sandbox. O painel nunca envia texto livre em produção. */
export class ErroEnvioLivreForaDoSandbox extends ErroCanalWhatsApp {
  constructor() {
    super('Texto ou imagem livre só pode ser enviado no modo sandbox.');
  }
}

/**
 * O envio pode ter saído: o POST partiu, mas a resposta não chegou, veio
 * 5xx, ou a prova do envio não foi guardada. Não se reenvia; o envio
 * fica para conferir pelo webhook ou à mão.
 */
export class ErroEnvioIncerto extends ErroCanalWhatsApp {
  constructor(mensagem: string, causa?: unknown) {
    super(mensagem, causa === undefined ? undefined : { causa });
  }
}

/** Assinatura de webhook inválida ou ausente. O evento não é processado. */
export class ErroAssinaturaWebhookInvalida extends ErroCanalWhatsApp {
  constructor() {
    super('Assinatura do webhook inválida ou ausente.');
  }
}

/** Cria o erro tipado certo para um código numérico do provedor. */
export function criarErroDoCodigo(
  codigo: number | undefined,
  mensagemProvedor?: string,
): ErroCanalWhatsApp {
  const mensagem = mensagemProvedor ?? 'O canal de WhatsApp rejeitou o envio.';
  switch (codigo) {
    case 131026:
      return new ErroNumeroSemWhatsApp(mensagem);
    case 131048:
      return new ErroLimiteDeEnvios(mensagem);
    case 131049:
      return new ErroLimiteMarketingPorPessoa(mensagem);
    case 131050:
      return new ErroParouDeReceberMarketing(mensagem);
    case 132015:
      return new ErroModeloPausado(mensagem);
    case 132016:
      return new ErroModeloDesativado(mensagem);
    default:
      return codigo === undefined
        ? new ErroCanalWhatsApp(mensagem)
        : new ErroCanalWhatsApp(mensagem, { codigo });
  }
}
