import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ordem: string[] = [];
const rpc = vi.hoisted(() => vi.fn());
const reler = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock('@/lib/webhook/servidor', () => ({ criarDependenciasWebhook: () => ({}) }));
vi.mock('@4zap/whatsapp', () => ({
  configuracaoKapsoDeAmbiente: () => ({ modo: 'producao' }),
  criarCanalKapso: () => ({}),
}));
vi.mock('../aquecimento/servidor', () => ({
  avaliarAquecimentoNoBanco: async () => {},
  lerLimiteAquecimento: async () => 50,
}));
vi.mock('../protecoes/servidor', () => ({
  aplicarProtecoesQualidadeNoBanco: async () => ({ qualidadeNumero: 'verde' }),
  contarTelefones24h: async () => 0,
}));
vi.mock('./loja-banco', () => ({ criarLojaIdempotenciaBanco: () => ({}) }));
vi.mock('./modelos-meta', () => ({
  marcarModeloDaCampanhaDesconhecido: async () => {},
  relerModelosDasCampanhasAtivas: reler,
}));

import { processarFilaPendente } from './servidor';

describe('processarFilaPendente: releitura dos Modelos antes do claim', () => {
  beforeEach(() => {
    ordem.length = 0;
    vi.useFakeTimers();
    // Terça-feira, 12h em Brasília: dentro da janela de envio.
    vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
    rpc.mockReset();
    reler.mockReset();
    rpc.mockImplementation(async () => {
      ordem.push('claim');
      return { data: [], error: null };
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('relê os Modelos e só depois reivindica o lote', async () => {
    reler.mockImplementation(async () => {
      ordem.push('releitura');
    });

    await processarFilaPendente(10);

    expect(ordem).toEqual(['releitura', 'claim']);
    expect(reler).toHaveBeenCalledWith(expect.objectContaining({ modo: 'producao' }));
  });

  it('falha na releitura não impede o claim', async () => {
    reler.mockRejectedValue(new Error('Meta fora do ar'));

    await processarFilaPendente(10).catch(() => undefined);

    expect(rpc).toHaveBeenCalledOnce();
  });
});
