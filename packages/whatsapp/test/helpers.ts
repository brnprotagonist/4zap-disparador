import { vi } from 'vitest';
import { criarCanalKapso, type ConfiguracaoKapso, type FuncaoFetch } from '../src/index.js';

export const CONFIG_BASE: Omit<ConfiguracaoKapso, 'modo'> = {
  chaveApi: 'chave-de-teste',
  idNumeroTelefone: '1906385232743451',
  idContaWhatsApp: '123456789012345',
  numerosTeste: ['+55 11 99999-8888'],
};

/** Fetch falso que registra as chamadas e responde com o corpo dado. */
export function criarFetchEspiao(corpo: unknown, status = 200) {
  const buscar = vi.fn<FuncaoFetch>(async () => {
    return new Response(JSON.stringify(corpo), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  return { buscar, chamadas: buscar.mock.calls };
}

export function criarCanal(modo: 'sandbox' | 'producao', buscar: FuncaoFetch) {
  return criarCanalKapso({ ...CONFIG_BASE, modo, buscar });
}

/** Corpo JSON da chamada `indice` do fetch espião, já parseado. */
export function corpoDaChamada(
  chamadas: ReadonlyArray<readonly [string, unknown?]>,
  indice: number,
): Record<string, unknown> {
  const chamada = chamadas[indice];
  if (chamada === undefined) throw new Error(`chamada ${indice} não aconteceu`);
  const init = chamada[1] as RequestInit | undefined;
  if (init?.body === undefined) throw new Error('chamada sem corpo');
  return JSON.parse(String(init.body)) as Record<string, unknown>;
}
