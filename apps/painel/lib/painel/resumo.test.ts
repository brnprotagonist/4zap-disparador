import { describe, expect, it, vi } from 'vitest';
import type { EstadoAquecimento } from '../aquecimento/trajetoria';
import type { Pendencia, ResumoPainel } from './tipos';

type Linha = Record<string, unknown>;
interface Filtro {
  nome: string;
  argumentos: unknown[];
}
interface Chamada {
  tabela: string;
  filtros: Filtro[];
  ranges: [number, number][];
}

function criarClienteFalso(dados: Record<string, Linha[]>, erros: Record<string, string> = {}) {
  const chamadas: Chamada[] = [];
  const from = (tabela: string) => {
    const chamada: Chamada = { tabela, filtros: [], ranges: [] };
    chamadas.push(chamada);
    const ordens: [string, boolean][] = [];
    const consulta: Record<string, unknown> = {};
    consulta.select = () => consulta;
    for (const filtro of ['eq', 'in', 'gte', 'lt', 'is']) {
      consulta[filtro] = (...argumentos: unknown[]) => {
        chamada.filtros.push({ nome: filtro, argumentos });
        return consulta;
      };
    }
    consulta.order = (coluna: string, opcoes?: { ascending?: boolean }) => {
      ordens.push([coluna, opcoes?.ascending !== false]);
      return consulta;
    };
    consulta.range = (de: number, ate: number) => {
      chamada.ranges.push([de, ate]);
      return consulta;
    };
    consulta.maybeSingle = () => {
      (consulta as { unico?: boolean }).unico = true;
      return consulta;
    };
    consulta.then = (
      resolver: (valor: { data: unknown; error: { message: string } | null }) => unknown,
      rejeitar: (erro: unknown) => unknown,
    ) => {
      const resultado = () => {
        if (erros[tabela]) return { data: null, error: { message: erros[tabela] } };
        let linhas = [...(dados[tabela] ?? [])];
        for (const filtro of chamada.filtros) {
          const [coluna, valor] = filtro.argumentos as [string, unknown];
          if (filtro.nome === 'eq') linhas = linhas.filter((linha) => linha[coluna] === valor);
          if (filtro.nome === 'in')
            linhas = linhas.filter((linha) => (valor as unknown[]).includes(linha[coluna]));
          if (filtro.nome === 'is' && valor === null) {
            linhas = linhas.filter(
              (linha) => linha[coluna] === null || linha[coluna] === undefined,
            );
          }
          if (filtro.nome === 'gte' || filtro.nome === 'lt') {
            linhas = linhas.filter((linha) => {
              const atual = Date.parse(String(linha[coluna]));
              const limite = Date.parse(String(valor));
              return filtro.nome === 'gte' ? atual >= limite : atual < limite;
            });
          }
        }
        for (const [coluna, ascendente] of [...ordens].reverse()) {
          linhas.sort((a, b) => {
            const va = String(a[coluna] ?? '');
            const vb = String(b[coluna] ?? '');
            return (va < vb ? -1 : va > vb ? 1 : 0) * (ascendente ? 1 : -1);
          });
        }
        if (chamada.ranges.length > 0) {
          const [de, ate] = chamada.ranges[chamada.ranges.length - 1]!;
          linhas = linhas.slice(de, ate + 1);
        }
        if ((consulta as { unico?: boolean }).unico) {
          return { data: linhas[0] ?? null, error: null };
        }
        return { data: linhas, error: null };
      };
      return Promise.resolve(resultado()).then(resolver, rejeitar);
    };
    return consulta;
  };
  return { cliente: { from }, chamadas };
}

let clienteAtual: ReturnType<typeof criarClienteFalso>['cliente'];
let chamadasAtuais: Chamada[] = [];

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({
  createAdminClient: () => clienteAtual,
}));

const { montarResumoPainel, obterResumoPainel } = await import('./resumo');

const ESTADO_DEGRAU_60: EstadoAquecimento = {
  respostaConexao: 'usado',
  origem: 'usado',
  inicio: '2026-11-01',
  degrau: 60,
  degrauDesde: '2026-11-20',
  parado: false,
  limiteDiario: 60,
  avaliadoEm: '2026-12-27',
  desceuEm: null,
};

function dadosBase() {
  return {
    hoje: '2026-12-27',
    estadoAquecimento: null,
    campanhas: [],
    enviosHoje: [],
    enviosNaFila: [],
    enviosIncerto: [],
    enviosCampanhasPausadas: [],
    respostasNovas: [],
  };
}

describe('montarResumoPainel', () => {
  it('estado enviando, pausado e parado conforme as campanhas e a fila', () => {
    const base = dadosBase();
    expect(
      montarResumoPainel({
        ...base,
        campanhas: [
          { id: 'c1', nome: 'Ativa', status: 'ativa', avisoPausa: null, quantidade: 10 },
          { id: 'c2', nome: 'Pausada', status: 'pausada', avisoPausa: null, quantidade: 10 },
        ],
        enviosNaFila: [{ campanhaId: 'c1' }],
      }).estado,
    ).toBe('enviando');
    expect(
      montarResumoPainel({
        ...base,
        campanhas: [
          { id: 'c1', nome: 'Ativa', status: 'ativa', avisoPausa: null, quantidade: 10 },
          { id: 'c2', nome: 'Pausada', status: 'pausada', avisoPausa: null, quantidade: 10 },
        ],
        enviosNaFila: [],
      }).estado,
    ).toBe('pausado');
    expect(
      montarResumoPainel({
        ...base,
        campanhas: [{ id: 'c1', nome: 'Ativa', status: 'ativa', avisoPausa: null, quantidade: 10 }],
        enviosNaFila: [],
      }).estado,
    ).toBe('parado');
  });

  it('conta só envios enviados dentro do dia de Brasília (23h30 sim, 00h30 não)', () => {
    const resumo = montarResumoPainel({
      ...dadosBase(),
      estadoAquecimento: ESTADO_DEGRAU_60,
      enviosHoje: [
        { status: 'enviada', enviadoEm: '2026-12-28T02:30:00Z' },
        { status: 'entregue', enviadoEm: '2026-12-28T02:45:00Z' },
        { status: 'lida', enviadoEm: '2026-12-28T03:30:00Z' },
        { status: 'respondida', enviadoEm: '2026-12-28T02:50:00Z' },
        { status: 'falhou', enviadoEm: '2026-12-28T02:55:00Z' },
        { status: 'incerto', enviadoEm: '2026-12-28T02:56:00Z' },
      ],
    });
    expect(resumo.enviadasHoje).toBe(3);
    expect(resumo.limiteHoje).toBe(60);
  });

  it('sem trajetória, limite é 250; trajetória parada zera o limite', () => {
    expect(montarResumoPainel(dadosBase()).limiteHoje).toBe(250);
    expect(
      montarResumoPainel({
        ...dadosBase(),
        estadoAquecimento: { ...ESTADO_DEGRAU_60, parado: true },
      }).limiteHoje,
    ).toBe(0);
  });

  it('monta pendências na ordem incerto, pausada, resposta nova (máx. 20, mais nova primeiro)', () => {
    const respostasNovas = Array.from({ length: 22 }, (_, indice) => ({
      id: `r${indice}`,
      empresa: `Empresa ${indice}`,
      texto: `texto ${indice}`,
      em: `2026-12-27T12:${String(indice).padStart(2, '0')}:00Z`,
    }));
    const resumo = montarResumoPainel({
      ...dadosBase(),
      campanhas: [
        { id: 'c1', nome: 'Campanha ativa', status: 'ativa', avisoPausa: null, quantidade: 50 },
        {
          id: 'c2',
          nome: 'Campanha pausada',
          status: 'pausada',
          avisoPausa: null,
          quantidade: 120,
        },
        {
          id: 'c3',
          nome: 'Campanha com aviso',
          status: 'pausada',
          avisoPausa: 'A mensagem recebeu bloqueios',
          quantidade: 20,
        },
        { id: 'c4', nome: 'Pausada sem fila', status: 'pausada', avisoPausa: null, quantidade: 5 },
      ],
      enviosNaFila: [{ campanhaId: 'c1' }, { campanhaId: 'c2' }, { campanhaId: 'c3' }],
      enviosIncerto: [
        { id: 'e1', campanhaId: 'c1', empresa: 'Incerta A', em: '2026-12-27T14:00:00Z' },
        { id: 'e2', campanhaId: 'c2', empresa: 'Incerta B', em: '2026-12-27T15:00:00Z' },
      ],
      enviosCampanhasPausadas: [
        { campanhaId: 'c2', status: 'enviada' },
        { campanhaId: 'c2', status: 'entregue' },
        { campanhaId: 'c2', status: 'falhou' },
        { campanhaId: 'c3', status: 'lida' },
      ],
      respostasNovas,
    });

    expect(resumo.respostasNovas).toBe(22);
    expect(resumo.pendencias.slice(0, 2)).toEqual([
      {
        tipo: 'envio_incerto',
        envioId: 'e1',
        empresa: 'Incerta A',
        campanha: 'Campanha ativa',
        em: '2026-12-27T14:00:00Z',
      },
      {
        tipo: 'envio_incerto',
        envioId: 'e2',
        empresa: 'Incerta B',
        campanha: 'Campanha pausada',
        em: '2026-12-27T15:00:00Z',
      },
    ]);
    expect(resumo.pendencias.slice(2, 4)).toEqual([
      {
        tipo: 'campanha_pausada',
        campanhaId: 'c2',
        campanha: 'Campanha pausada',
        motivo: 'Pausado por você',
        avisoPausa: null,
        enviadas: 2,
        total: 120,
      },
      {
        tipo: 'campanha_pausada',
        campanhaId: 'c3',
        campanha: 'Campanha com aviso',
        motivo: 'A mensagem recebeu bloqueios',
        avisoPausa: 'A mensagem recebeu bloqueios',
        enviadas: 1,
        total: 20,
      },
    ]);
    const novas = resumo.pendencias
      .slice(4)
      .filter(
        (pendencia): pendencia is Extract<Pendencia, { tipo: 'resposta_nova' }> =>
          pendencia.tipo === 'resposta_nova',
      );
    expect(novas).toHaveLength(20);
    expect(novas.map((item) => item.respostaId)).toEqual([
      'r21',
      'r20',
      'r19',
      'r18',
      'r17',
      'r16',
      'r15',
      'r14',
      'r13',
      'r12',
      'r11',
      'r10',
      'r9',
      'r8',
      'r7',
      'r6',
      'r5',
      'r4',
      'r3',
      'r2',
    ]);
    expect(resumo.pendencias).toHaveLength(24);
  });
});

describe('obterResumoPainel', () => {
  it('lê só a Conta da sessão, cruza os dados e ignora linhas de outra Conta', async () => {
    const fake = criarClienteFalso({
      aquecimento_numero: [
        {
          conta_id: 'c1',
          resposta_conexao: 'usado',
          origem: 'usado',
          inicio: '2026-11-01',
          degrau: 60,
          degrau_desde: '2026-11-20',
          parado: false,
          limite_diario: 60,
          avaliado_em: '2026-12-27',
          desceu_em: null,
        },
        {
          conta_id: 'c2',
          resposta_conexao: 'usado',
          origem: 'usado',
          inicio: '2026-11-01',
          degrau: 30,
          degrau_desde: '2026-11-20',
          parado: true,
          limite_diario: 0,
          avaliado_em: '2026-12-27',
          desceu_em: null,
        },
      ],
      campanhas: [
        {
          conta_id: 'c1',
          id: 'c1a',
          nome: 'Ativa',
          status: 'ativa',
          aviso_pausa: null,
          quantidade: 10,
        },
        {
          conta_id: 'c1',
          id: 'c1p',
          nome: 'Pausada',
          status: 'pausada',
          aviso_pausa: '',
          quantidade: 30,
        },
        {
          conta_id: 'c2',
          id: 'c2x',
          nome: 'Outra',
          status: 'ativa',
          aviso_pausa: null,
          quantidade: 99,
        },
      ],
      envios: [
        {
          conta_id: 'c1',
          id: 'e1',
          campanha_id: 'c1a',
          status: 'enviada',
          enviado_em: '2026-12-28T02:30:00Z',
          atualizado_em: '2026-12-28T02:30:00Z',
          razao_social: 'A',
        },
        {
          conta_id: 'c1',
          id: 'e2',
          campanha_id: 'c1a',
          status: 'lida',
          enviado_em: '2026-12-28T03:30:00Z',
          atualizado_em: '2026-12-28T03:30:00Z',
          razao_social: 'B',
        },
        {
          conta_id: 'c1',
          id: 'e3',
          campanha_id: 'c1a',
          status: 'incerto',
          enviado_em: null,
          atualizado_em: '2026-12-27T16:00:00Z',
          razao_social: 'Incerta',
        },
        {
          conta_id: 'c1',
          id: 'e4',
          campanha_id: 'c1a',
          status: 'na_fila',
          enviado_em: null,
          atualizado_em: '2026-12-27T10:00:00Z',
          razao_social: 'Fila ativa',
        },
        {
          conta_id: 'c1',
          id: 'e5',
          campanha_id: 'c1p',
          status: 'na_fila',
          enviado_em: null,
          atualizado_em: '2026-12-27T10:00:00Z',
          razao_social: 'Fila pausada',
        },
        {
          conta_id: 'c1',
          id: 'e6',
          campanha_id: 'c1p',
          status: 'entregue',
          enviado_em: '2026-12-26T15:00:00Z',
          atualizado_em: '2026-12-26T15:00:00Z',
          razao_social: 'Enviada pausada',
        },
        {
          conta_id: 'c2',
          id: 'e7',
          campanha_id: 'c2x',
          status: 'enviada',
          enviado_em: '2026-12-28T02:40:00Z',
          atualizado_em: '2026-12-28T02:40:00Z',
          razao_social: 'Outra Conta',
        },
      ],
      respostas: [
        {
          conta_id: 'c1',
          id: 'r1',
          razao_social: 'Resposta 1',
          texto: 'oi',
          recebida_em: '2026-12-27T12:00:00Z',
          lida_em: null,
        },
        {
          conta_id: 'c1',
          id: 'r2',
          razao_social: 'Resposta 2',
          texto: 'olá',
          recebida_em: '2026-12-27T13:00:00Z',
          lida_em: null,
        },
        {
          conta_id: 'c1',
          id: 'r3',
          razao_social: 'Lida',
          texto: 'já li',
          recebida_em: '2026-12-27T14:00:00Z',
          lida_em: '2026-12-27T14:05:00Z',
        },
        {
          conta_id: 'c2',
          id: 'r4',
          razao_social: 'Outra',
          texto: 'x',
          recebida_em: '2026-12-27T15:00:00Z',
          lida_em: null,
        },
      ],
    });
    clienteAtual = fake.cliente;
    chamadasAtuais = fake.chamadas;
    const resumo = await obterResumoPainel('c1', new Date('2026-12-28T02:30:00Z'));
    expect(resumo).toEqual<ResumoPainel>({
      estado: 'enviando',
      enviadasHoje: 1,
      limiteHoje: 60,
      respostasNovas: 2,
      pendencias: [
        {
          tipo: 'envio_incerto',
          envioId: 'e3',
          empresa: 'Incerta',
          campanha: 'Ativa',
          em: '2026-12-27T16:00:00Z',
        },
        {
          tipo: 'campanha_pausada',
          campanhaId: 'c1p',
          campanha: 'Pausada',
          motivo: 'Pausado por você',
          avisoPausa: null,
          enviadas: 1,
          total: 30,
        },
        {
          tipo: 'resposta_nova',
          respostaId: 'r2',
          empresa: 'Resposta 2',
          texto: 'olá',
          em: '2026-12-27T13:00:00Z',
        },
        {
          tipo: 'resposta_nova',
          respostaId: 'r1',
          empresa: 'Resposta 1',
          texto: 'oi',
          em: '2026-12-27T12:00:00Z',
        },
      ],
    });
    expect(chamadasAtuais.length).toBeGreaterThan(0);
    for (const chamada of chamadasAtuais) {
      expect(chamada.filtros).toContainEqual({ nome: 'eq', argumentos: ['conta_id', 'c1'] });
      if (chamada.tabela !== 'aquecimento_numero') {
        expect(chamada.ranges.length).toBeGreaterThan(0);
      }
    }
  });

  it('falha de qualquer consulta lança para o layout cair no resumo ausente', async () => {
    clienteAtual = criarClienteFalso({}, { campanhas: 'fora do ar' }).cliente;
    await expect(obterResumoPainel('c1')).rejects.toThrow(/fora do ar/);
  });
});
