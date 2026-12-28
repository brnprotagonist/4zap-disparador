import { describe, expect, it } from 'vitest';
import { marcarCampanhasConcluidas } from './conclusao';

const MAX_LINHAS = 1000;

interface CampanhaTeste {
  id: string;
  status: string;
}

interface EnvioTeste {
  id: string;
  campanha_id: string;
  status: string;
}

interface Atualizacao {
  valores: Record<string, unknown>;
  filtros: Array<[string, unknown]>;
  linhas: number;
}

interface Consulta {
  tabela: string;
  colunas: string;
  filtros: Array<[string, unknown]>;
  intervalo?: [number, number];
}

function bancoFalso(
  campanhas: CampanhaTeste[],
  envios: EnvioTeste[],
  opcoes: { erroLeitura?: boolean; erroUpdate?: boolean; aoLerEnvios?: () => void } = {},
) {
  const atualizacoes: Atualizacao[] = [];
  const consultas: Consulta[] = [];
  const from = (tabela: string) => {
    let operacao: 'select' | 'update' = 'select';
    let colunas = '';
    let valores: Record<string, unknown> = {};
    const filtros: Array<[string, unknown]> = [];
    let ordem: string | undefined;
    let intervalo: [number, number] | undefined;

    const passa = (linha: CampanhaTeste | EnvioTeste) =>
      filtros.every(([coluna, valor]) => {
        const atual = (linha as unknown as Record<string, unknown>)[coluna];
        return Array.isArray(valor) ? valor.includes(atual) : atual === valor;
      });

    const executarSelect = () => {
      consultas.push({ tabela, colunas, filtros, ...(intervalo ? { intervalo } : {}) });
      if (opcoes.erroLeitura) return { data: null, error: { message: 'banco fora' } };
      if (tabela === 'envios' && opcoes.aoLerEnvios) opcoes.aoLerEnvios();
      const base: Array<CampanhaTeste | EnvioTeste> = tabela === 'campanhas' ? campanhas : envios;
      const linhas = base.filter(passa);
      if (ordem) {
        linhas.sort((a, b) =>
          String((a as unknown as Record<string, unknown>)[ordem as string]).localeCompare(
            String((b as unknown as Record<string, unknown>)[ordem as string]),
          ),
        );
      }
      const de = intervalo?.[0] ?? 0;
      const ate = intervalo?.[1] ?? linhas.length - 1;
      const fatia = linhas.slice(de, Math.min(ate + 1, de + MAX_LINHAS));
      if (tabela === 'campanhas' && colunas.includes('envios(count)')) {
        return {
          data: fatia.map((campanha) => ({
            id: campanha.id,
            envios: [{ count: envios.filter((envio) => envio.campanha_id === campanha.id).length }],
          })),
          error: null,
        };
      }
      if (tabela === 'campanhas') return { data: fatia.map(({ id }) => ({ id })), error: null };
      return {
        data: (fatia as EnvioTeste[]).map((envio) => ({
          id: envio.id,
          campanha_id: envio.campanha_id,
        })),
        error: null,
      };
    };

    const executarUpdate = () => {
      if (opcoes.erroUpdate) return { data: null, error: { message: 'update falhou' } };
      if (tabela !== 'campanhas') return { data: [], error: null };
      const afetadas = campanhas.filter(passa);
      for (const campanha of afetadas) Object.assign(campanha, valores);
      atualizacoes.push({
        valores,
        filtros: filtros.map(([c, v]) => [c, v]),
        linhas: afetadas.length,
      });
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
      range: (de: number, ate: number) => {
        intervalo = [de, ate];
        return consulta;
      },
      then: (resolver: (valor: unknown) => unknown, rejeitar?: (erro: unknown) => unknown) => {
        const resultado = operacao === 'update' ? executarUpdate() : executarSelect();
        return Promise.resolve(resultado).then(resolver, rejeitar);
      },
    };
    return consulta;
  };
  return { supabase: { from } as never, atualizacoes, consultas };
}

const AGORA = new Date('2026-12-28T17:00:00.000Z');

describe('marcarCampanhasConcluidas', () => {
  it('conclui só Campanha ativa com ao menos um Envio e nenhum bloqueante', async () => {
    const campanhas: CampanhaTeste[] = [
      { id: 'c-entregue', status: 'ativa' },
      { id: 'c-falhou', status: 'ativa' },
      { id: 'c-na-fila', status: 'ativa' },
      { id: 'c-enviando', status: 'ativa' },
      { id: 'c-incerto', status: 'ativa' },
      { id: 'c-sem-envio', status: 'ativa' },
      { id: 'c-pausada', status: 'pausada' },
      { id: 'c-parada', status: 'parada' },
      { id: 'c-cancelada', status: 'cancelada' },
      { id: 'c-concluida', status: 'concluida' },
    ];
    const envios: EnvioTeste[] = [
      { id: 'e1', campanha_id: 'c-entregue', status: 'entregue' },
      { id: 'e2', campanha_id: 'c-falhou', status: 'falhou' },
      { id: 'e3', campanha_id: 'c-na-fila', status: 'entregue' },
      { id: 'e4', campanha_id: 'c-na-fila', status: 'na_fila' },
      { id: 'e5', campanha_id: 'c-enviando', status: 'enviando' },
      { id: 'e6', campanha_id: 'c-incerto', status: 'entregue' },
      { id: 'e7', campanha_id: 'c-incerto', status: 'incerto' },
      { id: 'e8', campanha_id: 'c-pausada', status: 'entregue' },
      { id: 'e9', campanha_id: 'c-parada', status: 'entregue' },
      { id: 'e10', campanha_id: 'c-cancelada', status: 'cancelada' },
      { id: 'e11', campanha_id: 'c-concluida', status: 'entregue' },
    ];
    const { supabase, atualizacoes, consultas } = bancoFalso(campanhas, envios);

    const total = await marcarCampanhasConcluidas(supabase, AGORA);

    expect(total).toBe(2);
    const status = new Map(campanhas.map((campanha) => [campanha.id, campanha.status]));
    expect(status.get('c-entregue')).toBe('concluida');
    expect(status.get('c-falhou')).toBe('concluida');
    const inalteradas: Array<[string, string]> = [
      ['c-na-fila', 'ativa'],
      ['c-enviando', 'ativa'],
      ['c-incerto', 'ativa'],
      ['c-sem-envio', 'ativa'],
      ['c-pausada', 'pausada'],
      ['c-parada', 'parada'],
      ['c-cancelada', 'cancelada'],
      ['c-concluida', 'concluida'],
    ];
    for (const [id, esperado] of inalteradas) {
      expect(status.get(id)).toBe(esperado);
    }
    expect(atualizacoes).toHaveLength(1);
    expect(atualizacoes[0]?.valores).toEqual({
      status: 'concluida',
      atualizado_em: AGORA.toISOString(),
    });
    expect(atualizacoes[0]?.filtros).toContainEqual(['status', 'ativa']);
    const idsAtualizados = atualizacoes[0]?.filtros.find(([coluna]) => coluna === 'id')?.[1];
    expect([...(idsAtualizados as string[])].sort()).toEqual(['c-entregue', 'c-falhou']);

    const leituraCampanhas = consultas.find((consulta) => consulta.tabela === 'campanhas');
    expect(leituraCampanhas?.colunas).toContain('envios(count)');
    expect(leituraCampanhas?.filtros).toContainEqual(['status', 'ativa']);
    const leituraEnvios = consultas.find((consulta) => consulta.tabela === 'envios');
    expect(leituraEnvios?.filtros).toContainEqual(['status', ['na_fila', 'enviando', 'incerto']]);
  });

  it('pagina além de 1.000 Campanhas e 1.000 Envios sem perder bloqueios', async () => {
    const campanhas: CampanhaTeste[] = [];
    const envios: EnvioTeste[] = [];
    for (let i = 0; i < 1050; i += 1) {
      const id = `a-${String(i).padStart(4, '0')}`;
      campanhas.push({ id, status: 'ativa' });
      envios.push({ id: `e-${String(i).padStart(4, '0')}`, campanha_id: id, status: 'entregue' });
    }
    campanhas.push({ id: 'zz-bloqueada-1', status: 'ativa' });
    for (let i = 0; i < 1000; i += 1) {
      envios.push({
        id: `p-${String(i).padStart(4, '0')}`,
        campanha_id: 'zz-bloqueada-1',
        status: 'na_fila',
      });
    }
    campanhas.push({ id: 'zz-bloqueada-2', status: 'ativa' });
    envios.push({ id: 'p-1000', campanha_id: 'zz-bloqueada-2', status: 'incerto' });
    campanhas.push({ id: 'zz-sem-envio', status: 'ativa' });
    const { supabase, atualizacoes } = bancoFalso(campanhas, envios);

    const total = await marcarCampanhasConcluidas(supabase, AGORA);

    expect(total).toBe(1050);
    const concluidas = new Set(
      campanhas.filter((campanha) => campanha.status === 'concluida').map(({ id }) => id),
    );
    expect(concluidas.size).toBe(1050);
    expect(concluidas.has('a-0000')).toBe(true);
    expect(concluidas.has('a-1049')).toBe(true);
    expect(concluidas.has('zz-bloqueada-1')).toBe(false);
    expect(concluidas.has('zz-bloqueada-2')).toBe(false);
    expect(concluidas.has('zz-sem-envio')).toBe(false);
    expect(atualizacoes.every((a) => a.linhas <= 200)).toBe(true);
  });

  it('UPDATE condicional não sobrescreve pausa feita entre a leitura e a gravação', async () => {
    const campanhas: CampanhaTeste[] = [
      { id: 'c1', status: 'ativa' },
      { id: 'c2', status: 'ativa' },
    ];
    const envios: EnvioTeste[] = [
      { id: 'e1', campanha_id: 'c1', status: 'entregue' },
      { id: 'e2', campanha_id: 'c2', status: 'entregue' },
    ];
    const { supabase, atualizacoes } = bancoFalso(campanhas, envios, {
      aoLerEnvios: () => {
        (campanhas[0] as CampanhaTeste).status = 'pausada';
      },
    });

    const total = await marcarCampanhasConcluidas(supabase, AGORA);

    expect(campanhas[0]?.status).toBe('pausada');
    expect(campanhas[1]?.status).toBe('concluida');
    expect(total).toBe(1);
    expect(atualizacoes[0]?.filtros).toContainEqual(['status', 'ativa']);
  });

  it('erro do banco ao gravar propaga para quem chamou', async () => {
    const { supabase } = bancoFalso(
      [{ id: 'c1', status: 'ativa' }],
      [{ id: 'e1', campanha_id: 'c1', status: 'entregue' }],
      { erroUpdate: true },
    );
    await expect(marcarCampanhasConcluidas(supabase, AGORA)).rejects.toThrow('update falhou');
  });
});
