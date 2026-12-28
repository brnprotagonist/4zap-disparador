/** Status de Envio que contam como mensagem enviada (o Envio já saiu do painel). */
export const STATUS_ENVIADOS = ['enviada', 'entregue', 'lida', 'respondida'] as const;

/** Status de Envio que contam como entregue pela Meta. */
export const STATUS_ENTREGUES = ['entregue', 'lida', 'respondida'] as const;

/** Status de Envio que contam como lido pela pessoa. */
export const STATUS_LIDAS = ['lida', 'respondida'] as const;

const ENVIADOS = new Set<string>(STATUS_ENVIADOS);
const ENTREGUES = new Set<string>(STATUS_ENTREGUES);
const LIDAS = new Set<string>(STATUS_LIDAS);

export function ehEnviado(status: string): boolean {
  return ENVIADOS.has(status);
}

export function ehEntregue(status: string): boolean {
  return ENTREGUES.has(status);
}

export function ehLida(status: string): boolean {
  return LIDAS.has(status);
}
