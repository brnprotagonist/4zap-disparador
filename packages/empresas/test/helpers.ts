import { vi } from 'vitest';
import type { FuncaoFetch } from '../src/index.js';

/** Fetch falso sequencial: responde cada corpo na ordem, registrando chamadas. */
export function criarFetchSequencial(corpos: unknown[]) {
  const buscar = vi.fn<FuncaoFetch>(async () => {
    const corpo = corpos.shift();
    return new Response(JSON.stringify(corpo), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  return { buscar, chamadas: buscar.mock.calls };
}

/** Fetch falso único, sempre com o mesmo corpo/status. */
export function criarFetchEspiao(corpo: unknown, status = 200) {
  const buscar = vi.fn<FuncaoFetch>(async () => {
    return new Response(JSON.stringify(corpo), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  return { buscar, chamadas: buscar.mock.calls };
}

/** Relógio falso: dormir avança o tempo, sem esperar de verdade. */
export function criarRelogioFalso() {
  let agora = 0;
  const dormidas: number[] = [];
  return {
    dormidas,
    agora: () => agora,
    dormir: async (ms: number) => {
      dormidas.push(ms);
      agora += ms;
    },
  };
}
