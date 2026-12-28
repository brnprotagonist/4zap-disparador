import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  contextoListaLimpa,
  TAMANHO_BLOCO_TELEFONES,
  telefonesEmNaoAceitouContato,
  telefonesRecentes90Dias,
} from './impedimentos.js';
import { aplicarListaLimpa, type EmpresaParaListaLimpa } from './lista-limpa.js';

type Linha = Record<string, string | null>;

/** PostgREST com `max_rows` = 1.000: nenhuma resposta passa disso, peça o que pedir. */
const MAX_ROWS = 1000;

interface Chamada {
  tabela: string;
  filtrosIn: Record<string, readonly string[]>;
  range?: [number, number];
}

function criarSupabaseFalso(tabelas: Record<string, Linha[]>) {
  const chamadas: Chamada[] = [];
  const cliente = {
    from(tabela: string) {
      const chamada: Chamada = { tabela, filtrosIn: {} };
      chamadas.push(chamada);
      const filtros: Array<(linha: Linha) => boolean> = [];
      let ordem: string | undefined;
      const builder = {
        select: () => builder,
        eq(coluna: string, valor: string) {
          filtros.push((linha) => linha[coluna] === valor);
          return builder;
        },
        in(coluna: string, valores: readonly string[]) {
          chamada.filtrosIn[coluna] = valores;
          filtros.push((linha) => valores.includes(linha[coluna] ?? ''));
          return builder;
        },
        or(expressao: string) {
          const condicoes = expressao.split(',').map((parte) => {
            const casamento = /^(\w+)\.gte\.(.+)$/.exec(parte);
            if (!casamento) throw new Error(`or não suportado: ${parte}`);
            return { coluna: casamento[1] ?? '', valor: casamento[2] ?? '' };
          });
          filtros.push((linha) =>
            condicoes.some(({ coluna, valor }) => (linha[coluna] ?? '') >= valor),
          );
          return builder;
        },
        order(coluna: string) {
          ordem = coluna;
          return builder;
        },
        range(de: number, ate: number) {
          chamada.range = [de, ate];
          return builder;
        },
        then<T>(resolver: (resposta: { data: Linha[]; error: null }) => T) {
          let linhas = (tabelas[tabela] ?? []).filter((linha) => filtros.every((f) => f(linha)));
          if (ordem !== undefined) {
            const coluna = ordem;
            linhas = [...linhas].sort((a, b) => (a[coluna] ?? '').localeCompare(b[coluna] ?? ''));
          }
          const [de, ate] = chamada.range ?? [0, linhas.length - 1];
          const data = linhas.slice(de, Math.min(ate + 1, de + MAX_ROWS));
          return Promise.resolve(resolver({ data, error: null }));
        },
      };
      return builder;
    },
  };
  return { supabase: cliente as unknown as SupabaseClient, chamadas };
}

const AGORA = new Date('2026-12-14T12:00:00.000Z');
const ONTEM = '2026-12-13T12:00:00.000Z';
const HA_100_DIAS = '2026-09-05T12:00:00.000Z';

function telefone(indice: number): string {
  return `+55119${String(indice).padStart(8, '0')}`;
}

function envio(indice: number, extra: Partial<Linha> = {}): Linha {
  return {
    id: `envio-${String(indice).padStart(6, '0')}`,
    conta_id: 'conta-1',
    telefone_e164: telefone(indice),
    status: 'enviada',
    criado_em: ONTEM,
    enviado_em: ONTEM,
    ...extra,
  };
}

describe('telefonesRecentes90Dias', () => {
  it('não perde telefones acima de 1.000 linhas', async () => {
    const envios = Array.from({ length: 1500 }, (_, indice) => envio(indice));
    const { supabase, chamadas } = criarSupabaseFalso({ envios });
    const daLista = Array.from({ length: 1500 }, (_, indice) => telefone(indice));

    const recentes = await telefonesRecentes90Dias(supabase, 'conta-1', daLista, AGORA);

    expect(recentes.size).toBe(1500);
    expect(
      chamadas.every(
        (chamada) => (chamada.filtrosIn.telefone_e164?.length ?? 0) <= TAMANHO_BLOCO_TELEFONES,
      ),
    ).toBe(true);
  });

  it('sem telefones, pagina a Conta inteira além de 1.000 linhas', async () => {
    const envios = Array.from({ length: 2300 }, (_, indice) => envio(indice));
    const { supabase } = criarSupabaseFalso({ envios });

    const recentes = await telefonesRecentes90Dias(supabase, 'conta-1', undefined, AGORA);

    expect(recentes.size).toBe(2300);
  });

  it('conta envio na fila, enviando e incerto, e ignora falhou, antigo e outra Conta', async () => {
    const envios = [
      envio(1, { status: 'na_fila', enviado_em: null }),
      envio(2, { status: 'enviando', enviado_em: null }),
      envio(3, { status: 'incerto' }),
      envio(4, { status: 'falhou' }),
      envio(5, { criado_em: HA_100_DIAS, enviado_em: HA_100_DIAS }),
      envio(6, { conta_id: 'conta-2' }),
      envio(7, { status: 'entregue', criado_em: HA_100_DIAS }),
    ];
    const { supabase } = criarSupabaseFalso({ envios });
    const daLista = [1, 2, 3, 4, 5, 6, 7].map(telefone);

    const recentes = await telefonesRecentes90Dias(supabase, 'conta-1', daLista, AGORA);

    expect([...recentes].sort()).toEqual([1, 2, 3, 7].map(telefone));
  });

  it('o telefone com envio na fila sai da lista limpa', async () => {
    const { supabase } = criarSupabaseFalso({
      envios: [envio(1, { status: 'na_fila', enviado_em: null })],
    });
    const empresas: EmpresaParaListaLimpa[] = [1, 2].map((indice) => ({
      cnpj: `4122233300${String(indice).padStart(4, '0')}`,
      razaoSocial: `Empresa ${indice}`,
      celular: telefone(indice),
      ehMei: false,
    }));

    const recentes = await telefonesRecentes90Dias(
      supabase,
      'conta-1',
      empresas.map((empresa) => empresa.celular ?? ''),
      AGORA,
    );
    const resultado = aplicarListaLimpa(empresas, {
      telefonesRecentes90Dias: recentes,
      naoAceitouContato: new Set(),
    });

    expect(resultado.removidasPorRegra.recebeuNosUltimos90Dias).toBe(1);
    expect(resultado.limpas.map((empresa) => empresa.celular)).toEqual([telefone(2)]);
  });

  it('lista vazia não consulta o banco', async () => {
    const { supabase, chamadas } = criarSupabaseFalso({ envios: [envio(1)] });

    expect((await telefonesRecentes90Dias(supabase, 'conta-1', [], AGORA)).size).toBe(0);
    expect(chamadas).toHaveLength(0);
  });
});

describe('telefonesEmNaoAceitouContato', () => {
  it('não perde telefones acima de 1.000 linhas e lê só a Conta', async () => {
    const linhas: Linha[] = Array.from({ length: 1200 }, (_, indice) => ({
      id: `nac-${String(indice).padStart(6, '0')}`,
      conta_id: indice === 0 ? 'conta-2' : 'conta-1',
      telefone_e164: telefone(indice),
    }));
    const { supabase } = criarSupabaseFalso({ nao_aceitou_contato: linhas });
    const daLista = Array.from({ length: 1200 }, (_, indice) => telefone(indice));

    const comLista = await telefonesEmNaoAceitouContato(supabase, 'conta-1', daLista);
    const semLista = await telefonesEmNaoAceitouContato(supabase, 'conta-1');

    expect(comLista.size).toBe(1199);
    expect(comLista.has(telefone(1199))).toBe(true);
    expect(comLista.has(telefone(0))).toBe(false);
    expect(semLista.size).toBe(1199);
  });
});

describe('contextoListaLimpa', () => {
  it('reconhece impedimento por empresa_id, ignora outra Conta e respeita os 90 dias', async () => {
    const vetado = telefone(100);
    const { supabase } = criarSupabaseFalso({
      envios: [
        envio(1, { empresa_id: 'emp-recente', telefone_e164: telefone(101) }),
        envio(2, {
          empresa_id: 'emp-outra-conta',
          telefone_e164: telefone(101),
          conta_id: 'conta-2',
        }),
        envio(3, {
          empresa_id: 'emp-vetada',
          telefone_e164: vetado,
          status: 'cancelada',
          criado_em: HA_100_DIAS,
          enviado_em: null,
        }),
        envio(4, {
          empresa_id: 'emp-vetada-outra-conta',
          telefone_e164: vetado,
          status: 'entregue',
          criado_em: HA_100_DIAS,
          enviado_em: HA_100_DIAS,
          conta_id: 'conta-2',
        }),
        envio(5, { empresa_id: 'emp-falhou', status: 'falhou' }),
        envio(6, {
          empresa_id: 'emp-antiga',
          criado_em: HA_100_DIAS,
          enviado_em: HA_100_DIAS,
        }),
      ],
      nao_aceitou_contato: [
        { id: 'nac-1', conta_id: 'conta-1', telefone_e164: vetado },
        { id: 'nac-2', conta_id: 'conta-2', telefone_e164: telefone(102) },
      ],
    });

    const contexto = await contextoListaLimpa(supabase, 'conta-1', AGORA);

    expect([...contexto.telefonesRecentes90Dias]).toEqual([telefone(101)]);
    expect([...(contexto.empresasRecentes90Dias ?? [])]).toEqual(['emp-recente']);
    expect([...contexto.naoAceitouContato]).toEqual([vetado]);
    expect([...(contexto.empresasNaoAceitouContato ?? [])]).toEqual(['emp-vetada']);
  });

  it('pagina Empresas acima de 1.000 nos envios recentes e no "não aceitou contato"', async () => {
    const enviosRecentes = Array.from({ length: 1500 }, (_, indice) =>
      envio(indice, { empresa_id: `emp-${indice}` }),
    );
    const telefonesVetados = Array.from({ length: 1200 }, (_, indice) => telefone(2000 + indice));
    const enviosVetados = telefonesVetados.map((telefoneE164, indice) =>
      envio(5000 + indice, {
        empresa_id: `emp-vetada-${indice}`,
        telefone_e164: telefoneE164,
        status: 'cancelada',
        criado_em: HA_100_DIAS,
        enviado_em: null,
      }),
    );
    const { supabase } = criarSupabaseFalso({
      envios: [...enviosRecentes, ...enviosVetados],
      nao_aceitou_contato: telefonesVetados.map((telefoneE164, indice) => ({
        id: `nac-${String(indice).padStart(6, '0')}`,
        conta_id: 'conta-1',
        telefone_e164: telefoneE164,
      })),
    });

    const contexto = await contextoListaLimpa(supabase, 'conta-1', AGORA);

    expect(contexto.empresasRecentes90Dias?.size).toBe(1500);
    expect(contexto.empresasNaoAceitouContato?.size).toBe(1200);
  });
});
