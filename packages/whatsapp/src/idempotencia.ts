/**
 * Idempotência de Envios.
 *
 * Cada envio recebe uma chave única escolhida pelo chamador. O mesmo
 * chave nunca sai duas vezes: a segunda chamada devolve o resultado
 * da primeira sem tocar na rede. O painel vai guardar as chaves no
 * banco; `LojaIdempotenciaMemoria` serve para testes e montagem local.
 */

/** Registro guardado depois que um Envio foi aceito pelo canal. */
export interface RegistroEnvio {
  chaveIdempotencia: string;
  idMensagem: string;
  destino: string;
}

/** Onde as chaves de idempotência moram. Injetável para o painel usar o banco. */
export interface LojaIdempotencia {
  obter(chaveIdempotencia: string): Promise<RegistroEnvio | undefined>;
  guardar(registro: RegistroEnvio): Promise<void>;
}

/** Implementação em memória, para testes. Não usar em produção com mais de um processo. */
export class LojaIdempotenciaMemoria implements LojaIdempotencia {
  readonly #registros = new Map<string, RegistroEnvio>();

  obter(chaveIdempotencia: string): Promise<RegistroEnvio | undefined> {
    return Promise.resolve(this.#registros.get(chaveIdempotencia));
  }

  guardar(registro: RegistroEnvio): Promise<void> {
    this.#registros.set(registro.chaveIdempotencia, { ...registro });
    return Promise.resolve();
  }
}
