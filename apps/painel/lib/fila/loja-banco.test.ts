import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { criarLojaIdempotenciaBanco } = await import('./loja-banco');

type Cliente = Parameters<typeof criarLojaIdempotenciaBanco>[0];

function clienteQueResponde(resultado: { data: unknown; error: { message: string } | null }) {
  const consulta = {
    select: () => consulta,
    eq: () => consulta,
    maybeSingle: async () => resultado,
  };
  return { from: () => consulta } as unknown as Cliente;
}

describe('criarLojaIdempotenciaBanco', () => {
  it('obter com erro de banco lança em vez de dizer "não enviado"', async () => {
    const loja = criarLojaIdempotenciaBanco(
      clienteQueResponde({ data: null, error: { message: 'conexão perdida' } }),
    );
    await expect(loja.obter('campanha-1:empresa-1')).rejects.toThrow(/conexão perdida/);
  });

  it('obter sem linha nem prova devolve undefined', async () => {
    const loja = criarLojaIdempotenciaBanco(clienteQueResponde({ data: null, error: null }));
    await expect(loja.obter('campanha-1:empresa-1')).resolves.toBeUndefined();
  });

  it('obter com id_mensagem_externo devolve a prova do envio', async () => {
    const loja = criarLojaIdempotenciaBanco(
      clienteQueResponde({
        data: { id_mensagem_externo: 'wamid.X', telefone_e164: '+5511999990000' },
        error: null,
      }),
    );
    await expect(loja.obter('c:e')).resolves.toEqual({
      chaveIdempotencia: 'c:e',
      idMensagem: 'wamid.X',
      destino: '+5511999990000',
    });
  });
});
