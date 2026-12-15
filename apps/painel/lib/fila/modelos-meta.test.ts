import { describe, expect, it, vi } from 'vitest';
import type { CanalWhatsApp } from '@4zap/whatsapp';
import {
  INTERVALO_RELEITURA_MINUTOS,
  marcarModeloDaCampanhaDesconhecido,
  relerModelosDasCampanhasAtivas,
} from './modelos-meta';

type Linhas = Record<string, unknown>[];

interface Chamada {
  tabela: string;
  operacao: 'select' | 'update';
  valores?: Record<string, unknown>;
  filtros: Array<[string, unknown]>;
}

/** Cliente de mentira: registra cada consulta e responde com `respostas[tabela]`. */
function bancoFalso(respostas: Record<string, Linhas>, erroEm?: string) {
  const chamadas: Chamada[] = [];
  const supabase = {
    from(tabela: string) {
      const chamada: Chamada = { tabela, operacao: 'select', filtros: [] };
      chamadas.push(chamada);
      const resultado = () =>
        erroEm === tabela
          ? { data: null, error: { message: 'banco fora' } }
          : { data: respostas[tabela] ?? [], error: null };
      const cadeia: Record<string, unknown> = {
        select: () => cadeia,
        update: (valores: Record<string, unknown>) => {
          chamada.operacao = 'update';
          chamada.valores = valores;
          return cadeia;
        },
        eq: (coluna: string, valor: unknown) => {
          chamada.filtros.push([coluna, valor]);
          return cadeia;
        },
        in: (coluna: string, valor: unknown) => {
          chamada.filtros.push([coluna, valor]);
          return cadeia;
        },
        lte: (coluna: string, valor: unknown) => {
          chamada.filtros.push([coluna, valor]);
          return cadeia;
        },
        maybeSingle: async () => {
          const r = resultado();
          return { data: (r.data as Linhas | null)?.[0] ?? null, error: r.error };
        },
        then: (ok: (v: unknown) => unknown, falha: (e: unknown) => unknown) =>
          Promise.resolve(resultado()).then(ok, falha),
      };
      return cadeia;
    },
  };
  return { supabase: supabase as never, chamadas };
}

const AGORA = new Date('2026-12-14T15:00:00.000Z');

function linhaModelo(parcial: Record<string, unknown> = {}) {
  return {
    id: 'modelo-1',
    conta_id: 'conta-1',
    nome: 'promocoes_outubro',
    categoria: 'marketing',
    categoria_aprovada: 'marketing',
    status: 'aprovado',
    simulado: false,
    imagem_url: 'https://exemplo.com/f.jpg',
    legenda: 'x',
    balao_2: null,
    balao_3: null,
    criado_em: '2026-12-01T00:00:00.000Z',
    ...parcial,
  };
}

function canalCom(status: string, categoria = 'marketing') {
  const lerModelo = vi.fn(async () => ({ status, categoria }));
  return { canal: { lerModelo } as unknown as CanalWhatsApp, lerModelo };
}

describe('relerModelosDasCampanhasAtivas', () => {
  it('relê os Modelos de campanhas ativas e grava o status novo filtrando conta_id e id', async () => {
    const { supabase, chamadas } = bancoFalso({
      campanhas: [{ modelo_id: 'modelo-1' }, { modelo_id: 'modelo-1' }],
      modelos: [linhaModelo()],
    });
    const { canal, lerModelo } = canalCom('desconhecido');

    await relerModelosDasCampanhasAtivas({ supabase, canal, modo: 'producao', agora: AGORA });

    expect(lerModelo).toHaveBeenCalledExactlyOnceWith('promocoes_outubro');
    const campanhas = chamadas.find((c) => c.tabela === 'campanhas');
    expect(campanhas?.filtros).toContainEqual(['status', 'ativa']);
    const leitura = chamadas.find((c) => c.tabela === 'modelos' && c.operacao === 'select');
    const limite = new Date(AGORA.getTime() - INTERVALO_RELEITURA_MINUTOS * 60_000).toISOString();
    expect(leitura?.filtros).toContainEqual(['atualizado_em', limite]);
    const gravacao = chamadas.find((c) => c.operacao === 'update');
    expect(gravacao?.valores).toMatchObject({
      status: 'desconhecido',
      atualizado_em: AGORA.toISOString(),
    });
    expect(gravacao?.filtros).toEqual([
      ['conta_id', 'conta-1'],
      ['id', 'modelo-1'],
    ]);
  });

  it('sem mudança na Meta ainda grava a hora da leitura, para respeitar os 15 minutos', async () => {
    const { supabase, chamadas } = bancoFalso({
      campanhas: [{ modelo_id: 'modelo-1' }],
      modelos: [linhaModelo()],
    });
    const { canal } = canalCom('aprovado');

    await relerModelosDasCampanhasAtivas({ supabase, canal, modo: 'producao', agora: AGORA });

    const gravacao = chamadas.find((c) => c.operacao === 'update');
    expect(gravacao?.valores).toEqual({ atualizado_em: AGORA.toISOString() });
    expect(gravacao?.filtros).toEqual([
      ['conta_id', 'conta-1'],
      ['id', 'modelo-1'],
    ]);
  });

  it('não chama a Meta quando nenhum Modelo está vencido (o banco só devolve os de mais de 15 minutos)', async () => {
    const { supabase } = bancoFalso({ campanhas: [{ modelo_id: 'modelo-1' }], modelos: [] });
    const { canal, lerModelo } = canalCom('aprovado');

    await relerModelosDasCampanhasAtivas({ supabase, canal, modo: 'producao', agora: AGORA });

    expect(lerModelo).not.toHaveBeenCalled();
  });

  it('não relê Modelo simulado, reprovado, nem no Modo sandbox', async () => {
    const { supabase } = bancoFalso({
      campanhas: [{ modelo_id: 'a' }, { modelo_id: 'b' }],
      modelos: [
        linhaModelo({ id: 'a', simulado: true }),
        linhaModelo({ id: 'b', status: 'reprovado' }),
      ],
    });
    const { canal, lerModelo } = canalCom('aprovado');
    await relerModelosDasCampanhasAtivas({ supabase, canal, modo: 'producao', agora: AGORA });
    await relerModelosDasCampanhasAtivas({ supabase, canal, modo: 'sandbox', agora: AGORA });
    expect(lerModelo).not.toHaveBeenCalled();
  });

  it('falha da Meta registra o erro, segue com os outros Modelos e não muda o status do que falhou', async () => {
    const { supabase, chamadas } = bancoFalso({
      campanhas: [{ modelo_id: 'a' }, { modelo_id: 'b' }],
      modelos: [linhaModelo({ id: 'a', nome: 'um' }), linhaModelo({ id: 'b', nome: 'dois' })],
    });
    const lerModelo = vi.fn(async (nome: string) => {
      if (nome === 'um') throw new Error('Meta fora do ar');
      return { status: 'desconhecido', categoria: 'marketing' };
    });
    const registrarErro = vi.fn();

    await relerModelosDasCampanhasAtivas({
      supabase,
      canal: { lerModelo } as unknown as CanalWhatsApp,
      modo: 'producao',
      agora: AGORA,
      registrarErro,
    });

    expect(registrarErro).toHaveBeenCalledOnce();
    const gravacoes = chamadas.filter((c) => c.operacao === 'update');
    expect(gravacoes).toHaveLength(2);
    expect(gravacoes[0]?.valores).toEqual({ atualizado_em: AGORA.toISOString() });
    expect(gravacoes[0]?.filtros).toEqual([
      ['conta_id', 'conta-1'],
      ['id', 'a'],
    ]);
    expect(gravacoes[1]?.filtros).toContainEqual(['id', 'b']);
  });

  it('depois de uma falha da Meta, a releitura do minuto seguinte não chama a Meta', async () => {
    // O banco de verdade só devolve Modelos com atualizado_em de 15 minutos atrás ou mais:
    // aqui o relógio do falso reproduz isso a partir da hora gravada na falha.
    let atualizadoEm = '2026-12-14T14:00:00.000Z';
    const supabase = {
      from(tabela: string) {
        let limite = '';
        let gravado: string | undefined;
        const cadeia: Record<string, unknown> = {
          select: () => cadeia,
          update: (v: { atualizado_em: string }) => {
            gravado = v.atualizado_em;
            return cadeia;
          },
          eq: () => cadeia,
          in: () => cadeia,
          lte: (_c: string, v: string) => {
            limite = v;
            return cadeia;
          },
          then: (ok: (v: unknown) => unknown) => {
            if (gravado !== undefined) atualizadoEm = gravado;
            const dados =
              tabela === 'campanhas'
                ? [{ modelo_id: 'modelo-1' }]
                : atualizadoEm <= limite
                  ? [linhaModelo()]
                  : [];
            return Promise.resolve({ data: dados, error: null }).then(ok);
          },
        };
        return cadeia;
      },
    } as never;
    const lerModelo = vi.fn(async () => {
      throw new Error('Meta fora do ar');
    });
    const canal = { lerModelo } as unknown as CanalWhatsApp;

    await relerModelosDasCampanhasAtivas({
      supabase,
      canal,
      modo: 'producao',
      agora: AGORA,
      registrarErro: vi.fn(),
    });
    await relerModelosDasCampanhasAtivas({
      supabase,
      canal,
      modo: 'producao',
      agora: new Date(AGORA.getTime() + 60_000),
      registrarErro: vi.fn(),
    });

    expect(lerModelo).toHaveBeenCalledOnce();
  });

  it('falha do banco na releitura não lança', async () => {
    const { supabase } = bancoFalso({}, 'campanhas');
    const { canal } = canalCom('aprovado');
    const registrarErro = vi.fn();
    await expect(
      relerModelosDasCampanhasAtivas({
        supabase,
        canal,
        modo: 'producao',
        agora: AGORA,
        registrarErro,
      }),
    ).resolves.toBeUndefined();
    expect(registrarErro).toHaveBeenCalledOnce();
  });
});

describe('marcarModeloDaCampanhaDesconhecido', () => {
  it('acha o Modelo da campanha e o marca desconhecido filtrando conta_id e id', async () => {
    const { supabase, chamadas } = bancoFalso({ campanhas: [{ modelo_id: 'modelo-9' }] });

    await marcarModeloDaCampanhaDesconhecido(supabase, 'conta-1', 'campanha-1', AGORA);

    const busca = chamadas.find((c) => c.tabela === 'campanhas');
    expect(busca?.filtros).toEqual([
      ['conta_id', 'conta-1'],
      ['id', 'campanha-1'],
    ]);
    const gravacao = chamadas.find((c) => c.tabela === 'modelos');
    expect(gravacao?.valores).toEqual({
      status: 'desconhecido',
      atualizado_em: AGORA.toISOString(),
    });
    expect(gravacao?.filtros).toEqual([
      ['conta_id', 'conta-1'],
      ['id', 'modelo-9'],
    ]);
  });

  it('campanha que não existe na Conta não grava nada', async () => {
    const { supabase, chamadas } = bancoFalso({ campanhas: [] });
    await marcarModeloDaCampanhaDesconhecido(supabase, 'conta-1', 'campanha-x', AGORA);
    expect(chamadas.some((c) => c.operacao === 'update')).toBe(false);
  });
});
