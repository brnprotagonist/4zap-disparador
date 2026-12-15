import { beforeEach, describe, expect, it, vi } from 'vitest';

const leituras: string[] = [];

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({
  createAdminClient: () => {
    leituras.push('cliente');
    throw new Error('não deveria ler o banco');
  },
}));

const { carregarCaixaDeRespostas } = await import('./servidor');

beforeEach(() => {
  leituras.length = 0;
});

describe('carregarCaixaDeRespostas', () => {
  it('Conta bloqueada: devolve a mensagem de bloqueio sem ler o banco', async () => {
    const caixa = await carregarCaixaDeRespostas({ situacao: 'bloqueada' });
    expect(caixa).toEqual({
      respostas: [],
      avisos: [],
      erroCarregar: 'Esta conta está bloqueada. Fale com o suporte.',
    });
    expect(leituras).toEqual([]);
  });

  it('sem Conta: mantém a mensagem antiga', async () => {
    const caixa = await carregarCaixaDeRespostas({ situacao: 'sem_conta' });
    expect(caixa.erroCarregar).toBe('Usuário sem conta vinculada.');
    expect(leituras).toEqual([]);
  });

  it('Conta livre: lê o banco (aqui falha de propósito e vira erroCarregar)', async () => {
    const caixa = await carregarCaixaDeRespostas({ situacao: 'ok', contaId: 'c1' });
    expect(leituras).not.toEqual([]);
    expect(caixa.erroCarregar).toMatch(/não deveria ler/);
  });
});
