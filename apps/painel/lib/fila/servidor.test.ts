import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  ordem: [] as string[],
  rpc: vi.fn(),
  from: vi.fn(),
  reler: vi.fn(),
  contar: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({
  createAdminClient: () => ({ rpc: mocks.rpc, from: mocks.from }),
}));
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
  contarTelefones24h: mocks.contar,
}));
vi.mock('./loja-banco', () => ({ criarLojaIdempotenciaBanco: () => ({}) }));
vi.mock('./modelos-meta', () => ({
  marcarModeloDaCampanhaDesconhecido: async () => {},
  relerModelosDasCampanhasAtivas: mocks.reler,
}));

import { processarFilaPendente } from './servidor';

interface CampanhaTeste {
  id: string;
  status: string;
}

interface EnvioTeste {
  id: string;
  campanha_id: string;
  status: string;
}

function configurarBanco(opcoes: {
  campanhas?: CampanhaTeste[];
  envios?: EnvioTeste[];
  erroLeitura?: boolean;
}) {
  const campanhas = opcoes.campanhas ?? [];
  const envios = opcoes.envios ?? [];
  const atualizacoes: Array<{
    valores: Record<string, unknown>;
    filtros: Array<[string, unknown]>;
  }> = [];

  mocks.from.mockImplementation((tabela: string) => {
    let operacao: 'select' | 'update' = 'select';
    let colunas = '';
    let valores: Record<string, unknown> = {};
    const filtros: Array<[string, unknown]> = [];
    let ordem: string | undefined;
    const passa = (linha: CampanhaTeste | EnvioTeste) =>
      filtros.every(([coluna, valor]) => {
        const atual = (linha as unknown as Record<string, unknown>)[coluna];
        return Array.isArray(valor) ? valor.includes(atual) : atual === valor;
      });

    const executarLeitura = () => {
      if (opcoes.erroLeitura) return { data: null, error: { message: 'campanhas fora' } };
      const base: Array<CampanhaTeste | EnvioTeste> = tabela === 'campanhas' ? campanhas : envios;
      const linhas = base.filter(passa);
      if (ordem) {
        linhas.sort((a, b) =>
          String((a as unknown as Record<string, unknown>)[ordem as string]).localeCompare(
            String((b as unknown as Record<string, unknown>)[ordem as string]),
          ),
        );
      }
      if (tabela === 'campanhas' && colunas.includes('envios(count)')) {
        return {
          data: linhas.map((campanha) => ({
            id: campanha.id,
            envios: [{ count: envios.filter((envio) => envio.campanha_id === campanha.id).length }],
          })),
          error: null,
        };
      }
      if (tabela === 'campanhas') return { data: linhas.map(({ id }) => ({ id })), error: null };
      return {
        data: (linhas as EnvioTeste[]).map((envio) => ({
          id: envio.id,
          campanha_id: envio.campanha_id,
        })),
        error: null,
      };
    };

    const executarUpdate = () => {
      if (tabela !== 'campanhas') return { data: [], error: null };
      const afetadas = campanhas.filter(passa);
      for (const campanha of afetadas) Object.assign(campanha, valores);
      atualizacoes.push({ valores, filtros: filtros.map(([c, v]) => [c, v]) });
      mocks.ordem.push('conclusao');
      return { data: afetadas.map(({ id }) => ({ id })), error: null };
    };

    const consulta = {
      select: (colunasPedidas?: string) => {
        if (operacao === 'select') colunas = colunasPedidas ?? '';
        return consulta;
      },
      update: (novosValores: Record<string, unknown>) => {
        operacao = 'update';
        valores = novosValores;
        return consulta;
      },
      eq: (coluna: string, valor: unknown) => {
        filtros.push([coluna, valor]);
        return consulta;
      },
      in: (coluna: string, valoresDoFiltro: unknown[]) => {
        filtros.push([coluna, valoresDoFiltro]);
        return consulta;
      },
      order: (coluna: string) => {
        ordem = coluna;
        return consulta;
      },
      range: () => consulta,
      then: (resolver: (valor: unknown) => unknown, rejeitar?: (erro: unknown) => unknown) => {
        const resultado = operacao === 'update' ? executarUpdate() : executarLeitura();
        return Promise.resolve(resultado).then(resolver, rejeitar);
      },
    };
    return consulta;
  });

  return { campanhas, atualizacoes };
}

describe('processarFilaPendente: releitura dos Modelos antes do claim', () => {
  beforeEach(() => {
    mocks.ordem.length = 0;
    vi.useFakeTimers();
    // Terça-feira, 12h em Brasília: dentro da janela de envio.
    vi.setSystemTime(new Date('2026-12-15T15:00:00.000Z'));
    mocks.rpc.mockReset();
    mocks.reler.mockReset();
    mocks.from.mockReset();
    mocks.contar.mockReset();
    mocks.contar.mockResolvedValue(0);
    mocks.rpc.mockImplementation(async () => {
      mocks.ordem.push('claim');
      return { data: [], error: null };
    });
    configurarBanco({});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('relê os Modelos e só depois reivindica o lote', async () => {
    mocks.reler.mockImplementation(async () => {
      mocks.ordem.push('releitura');
    });

    await processarFilaPendente(10);

    expect(mocks.ordem).toEqual(['releitura', 'claim']);
    expect(mocks.reler).toHaveBeenCalledWith(expect.objectContaining({ modo: 'producao' }));
  });

  it('falha na releitura não impede o claim', async () => {
    mocks.reler.mockRejectedValue(new Error('Meta fora do ar'));

    await processarFilaPendente(10).catch(() => undefined);

    expect(mocks.rpc).toHaveBeenCalledOnce();
  });

  it('conclui as Campanhas finalizadas ao fim de uma rodada sem linhas reivindicadas', async () => {
    const banco = configurarBanco({
      campanhas: [
        { id: 'c1', status: 'ativa' },
        { id: 'c2', status: 'ativa' },
      ],
      envios: [
        { id: 'e1', campanha_id: 'c1', status: 'entregue' },
        { id: 'e2', campanha_id: 'c2', status: 'na_fila' },
      ],
    });
    mocks.reler.mockImplementation(async () => {
      mocks.ordem.push('releitura');
    });

    const resumo = await processarFilaPendente(10);

    expect(resumo.reclamados).toBe(0);
    expect(mocks.ordem).toEqual(['releitura', 'claim', 'conclusao']);
    expect(banco.atualizacoes).toHaveLength(1);
    expect(banco.atualizacoes[0]?.valores).toMatchObject({ status: 'concluida' });
    expect(banco.campanhas.find((c) => c.id === 'c1')?.status).toBe('concluida');
    expect(banco.campanhas.find((c) => c.id === 'c2')?.status).toBe('ativa');
  });

  it('conclui as Campanhas finalizadas mesmo fora da janela de envio', async () => {
    vi.setSystemTime(new Date('2026-12-15T21:00:00.000Z')); // terça 18h em Brasília
    const banco = configurarBanco({
      campanhas: [{ id: 'c1', status: 'ativa' }],
      envios: [{ id: 'e1', campanha_id: 'c1', status: 'entregue' }],
    });

    const resumo = await processarFilaPendente(10);

    expect(resumo.reclamados).toBe(0);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(banco.campanhas[0]?.status).toBe('concluida');
  });

  it('conclui as Campanhas finalizadas quando o lote do dia é zero', async () => {
    mocks.contar.mockResolvedValue(250);
    const banco = configurarBanco({
      campanhas: [{ id: 'c1', status: 'ativa' }],
      envios: [{ id: 'e1', campanha_id: 'c1', status: 'entregue' }],
    });

    const resumo = await processarFilaPendente(10);

    expect(resumo.reclamados).toBe(0);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(banco.campanhas[0]?.status).toBe('concluida');
  });

  it('falha ao concluir é registrada e não muda o resultado da rodada', async () => {
    configurarBanco({ erroLeitura: true });
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});

    const resumo = await processarFilaPendente(10);

    expect(resumo).toEqual({
      reclamados: 0,
      enviadas: 0,
      falharam: 0,
      reagendadas: 0,
      incertos: 0,
      ignoradas: 0,
    });
    expect(erro).toHaveBeenCalledWith(expect.stringContaining('Conclusão das Campanhas falhou'));
  });
});
