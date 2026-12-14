/** Erros do pacote de empresas (CNPJá e IA de filtros), em português. */

export class ErroEmpresas extends Error {
  constructor(mensagem: string, opcoes?: { causa?: unknown }) {
    super(mensagem, opcoes?.causa !== undefined ? { cause: opcoes.causa } : undefined);
    this.name = 'ErroEmpresas';
  }
}

/** Falha ao falar com o CNPJá (HTTP, rede ou resposta inesperada). */
export class ErroCnpja extends ErroEmpresas {
  readonly status: number | undefined;
  readonly codigo: string | undefined;

  constructor(
    mensagem: string,
    opcoes?: { status?: number; codigo?: string; causa?: unknown },
  ) {
    super(mensagem, opcoes);
    this.name = 'ErroCnpja';
    const status = opcoes?.status;
    const codigo = opcoes?.codigo;
    this.status = status;
    this.codigo = codigo;
  }
}

/** Cota do CNPJá esgotada (HTTP 402): no plano grátis as consultas param até renovar. */
export class ErroCotaCnpjaEsgotada extends ErroCnpja {
  constructor(codigo: string | undefined) {
    super(
      codigo === 'LIVE_QUERY_QUOTA_EXCEEDED'
        ? 'Cota de consultas em tempo real do CNPJá esgotada no período.'
        : 'Cota de consultas em cache do CNPJá esgotada no período.',
      codigo !== undefined ? { status: 402, codigo } : { status: 402 },
    );
    this.name = 'ErroCotaCnpjaEsgotada';
  }
}

/** Falha da IA ao converter a frase em filtros (rede, HTTP ou JSON fora do esperado). */
export class ErroIaFiltros extends ErroEmpresas {
  constructor(mensagem: string, opcoes?: { causa?: unknown }) {
    super(mensagem, opcoes);
    this.name = 'ErroIaFiltros';
  }
}
