import { beforeEach, describe, expect, it, vi } from 'vitest';

type Linha = Record<string, unknown>;

const MAX_ROWS = 1000;

interface OpcoesBanco {
  falharEm?: string;
}

interface Chamada {
  tabela: string;
  acao: string;
  eq: Record<string, unknown>;
  filtrosIn: Record<string, string[]>;
}

function criarBanco(tabelasIniciais: Record<string, Linha[]>, opcoes: OpcoesBanco = {}) {
  const tabelas: Record<string, Linha[]> = {};
  for (const [nome, linhas] of Object.entries(tabelasIniciais)) {
    tabelas[nome] = linhas.map((linha) => ({ ...linha }));
  }
  const chamadas: Chamada[] = [];
  let proximoId = 1;
  const gerarId = (tabela: string) => `${tabela}-${proximoId++}`;
  const TABELAS_COM_ID = new Set(['empresas', 'listas', 'nao_aceitou_contato', 'envios']);
  const cliente = {
    from(tabela: string) {
      const chamada: Chamada = { tabela, acao: 'select', eq: {}, filtrosIn: {} };
      chamadas.push(chamada);
      const filtros: Array<(linha: Linha) => boolean> = [];
      const ordens: Array<{ coluna: string; ascending: boolean }> = [];
      let intervalo: [number, number] | undefined;
      let operacao: 'select' | 'insert' | 'upsert' | 'delete' = 'select';
      let linhasOperacao: Linha[] = [];
      let configUpsert: { onConflict?: string; ignoreDuplicates?: boolean } = {};
      let unico = false;

      const colunasConflito = () => (configUpsert.onConflict ?? '').split(',').map((c) => c.trim());
      const chaveUnica = (linha: Linha) =>
        colunasConflito()
          .map((coluna) => String(linha[coluna] ?? ''))
          .join('|');

      const processar = () => {
        if (opcoes.falharEm === `${tabela}:${operacao}`) {
          return { data: null, error: { message: 'falha simulada' } };
        }
        if (operacao === 'insert' || operacao === 'upsert') {
          const linhasTabela = (tabelas[tabela] ??= []);
          if (operacao === 'insert') {
            const inseridas = linhasOperacao.map((linha) => {
              const nova = { ...linha };
              if (TABELAS_COM_ID.has(tabela) && nova.id === undefined) nova.id = gerarId(tabela);
              return nova;
            });
            linhasTabela.push(...inseridas);
            return { data: unico ? (inseridas[0] ?? null) : inseridas, error: null };
          }
          const inseridas: Linha[] = [];
          for (const linha of linhasOperacao) {
            const chave = chaveUnica(linha);
            const indice = linhasTabela.findIndex((existente) => chaveUnica(existente) === chave);
            if (indice >= 0) {
              if (configUpsert.ignoreDuplicates) continue;
              const atualizada = { ...linhasTabela[indice], ...linha };
              linhasTabela[indice] = atualizada;
              inseridas.push(atualizada);
              continue;
            }
            const nova = { ...linha };
            if (TABELAS_COM_ID.has(tabela) && nova.id === undefined) nova.id = gerarId(tabela);
            linhasTabela.push(nova);
            inseridas.push(nova);
          }
          return { data: unico ? (inseridas[0] ?? null) : inseridas, error: null };
        }
        if (operacao === 'delete') {
          tabelas[tabela] = (tabelas[tabela] ?? []).filter(
            (linha) => !filtros.every((filtro) => filtro(linha)),
          );
          return { data: null, error: null };
        }
        let linhas = (tabelas[tabela] ?? []).filter((linha) =>
          filtros.every((filtro) => filtro(linha)),
        );
        for (const { coluna, ascending } of [...ordens].reverse()) {
          linhas = [...linhas].sort((a, b) => {
            const comparacao = String(a[coluna] ?? '').localeCompare(String(b[coluna] ?? ''));
            return ascending ? comparacao : -comparacao;
          });
        }
        if (intervalo) {
          const [de, ate] = intervalo;
          linhas = linhas.slice(de, Math.min(ate + 1, de + MAX_ROWS));
        }
        return { data: unico ? (linhas[0] ?? null) : linhas, error: null };
      };

      const builder = {
        select() {
          return builder;
        },
        insert(linhas: Linha | Linha[]) {
          operacao = 'insert';
          chamada.acao = 'insert';
          linhasOperacao = Array.isArray(linhas) ? linhas : [linhas];
          return builder;
        },
        upsert(
          linhas: Linha | Linha[],
          config: { onConflict?: string; ignoreDuplicates?: boolean } = {},
        ) {
          operacao = 'upsert';
          chamada.acao = 'upsert';
          linhasOperacao = Array.isArray(linhas) ? linhas : [linhas];
          configUpsert = config;
          return builder;
        },
        delete() {
          operacao = 'delete';
          chamada.acao = 'delete';
          return builder;
        },
        eq(coluna: string, valor: unknown) {
          chamada.eq[coluna] = valor;
          filtros.push((linha) => linha[coluna] === valor);
          return builder;
        },
        in(coluna: string, valores: readonly string[]) {
          chamada.filtrosIn[coluna] = [...valores];
          filtros.push((linha) => valores.includes(String(linha[coluna] ?? '')));
          return builder;
        },
        or(expressao: string) {
          const condicoes = expressao.split(',').map((parte) => {
            const casamento = /^(\w+)\.gte\.(.+)$/.exec(parte);
            if (!casamento) throw new Error(`or não suportado: ${parte}`);
            return { coluna: casamento[1] ?? '', valor: casamento[2] ?? '' };
          });
          filtros.push((linha) =>
            condicoes.some(({ coluna, valor }) => String(linha[coluna] ?? '') >= valor),
          );
          return builder;
        },
        order(coluna: string, opcoesOrder?: { ascending?: boolean }) {
          ordens.push({ coluna, ascending: opcoesOrder?.ascending !== false });
          return builder;
        },
        range(de: number, ate: number) {
          intervalo = [de, ate];
          return builder;
        },
        single() {
          unico = true;
          return builder;
        },
        maybeSingle() {
          unico = true;
          return builder;
        },
        then<T>(resolver: (valor: { data: unknown; error: unknown }) => T) {
          return Promise.resolve(processar()).then(resolver);
        },
      };
      return builder;
    },
  };
  return { cliente, chamadas, tabelas };
}

const estado = vi.hoisted(() => ({
  banco: undefined as ReturnType<typeof criarBanco> | undefined,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({
  createAdminClient: () => {
    if (!estado.banco) throw new Error('Banco falso não configurado.');
    return estado.banco.cliente;
  },
}));
vi.mock('@/lib/empresas/servidor', () => ({ obterContaIdDoUsuario: vi.fn() }));
vi.mock('@/lib/empresas/linhas', async () => await import('../empresas/linhas'));

const { criarListaUniao, importarCsv, listarListasDaConta, previaListaLimpa, salvarListaLimpa } =
  await import('./servidor');

function telefone(indice: number): string {
  return `+55119${String(indice).padStart(8, '0')}`;
}

function empresa(indice: number, extra: Partial<Linha> = {}): Linha {
  return {
    id: `e-${String(indice).padStart(5, '0')}`,
    conta_id: 'conta-1',
    cnpj: String(10000000000000 + indice),
    razao_social: `Empresa ${indice}`,
    nome_fantasia: null,
    cidade: 'São Paulo',
    uf: 'SP',
    situacao_codigo: 'ACTIVE',
    situacao: 'ativa',
    celular: telefone(indice),
    eh_mei: false,
    ...extra,
  };
}

function vinculo(listaId: string, empresaId: string, contaId = 'conta-1'): Linha {
  return { conta_id: contaId, lista_id: listaId, empresa_id: empresaId };
}

function lista(id: string, nome: string, contaId = 'conta-1'): Linha {
  return { id, conta_id: contaId, nome, criado_em: '2026-12-20T12:00:00.000Z' };
}

beforeEach(() => {
  estado.banco = undefined;
});

describe('listarListasDaConta', () => {
  it('conta mais de 1.000 empresas e concorda com previaListaLimpa', async () => {
    const limpas = Array.from({ length: 1200 }, (_, indice) => empresa(indice));
    const removidas = [
      empresa(1200, { celular: null }),
      empresa(1201, { situacao_codigo: 'BAIXADA', situacao: 'baixada' }),
      empresa(1202, { eh_mei: true }),
      empresa(1203),
      empresa(1204),
    ];
    const empresas = [...limpas, ...removidas];
    const agora = new Date().toISOString();
    const banco = criarBanco({
      empresas,
      listas: [lista('L1', 'Grande')],
      lista_empresas: empresas.map((linha) => vinculo('L1', String(linha.id))),
      envios: [
        {
          id: 'envio-1',
          conta_id: 'conta-1',
          telefone_e164: telefone(1203),
          status: 'enviada',
          criado_em: agora,
          enviado_em: agora,
        },
      ],
      nao_aceitou_contato: [{ id: 'nac-1', conta_id: 'conta-1', telefone_e164: telefone(1204) }],
    });
    estado.banco = banco;

    const listas = await listarListasDaConta('conta-1');

    expect(listas).toHaveLength(1);
    expect(listas[0]?.quantidadeEmpresas).toBe(1205);
    expect(listas[0]?.prontas).toBe(1200);
    expect(listas[0]?.removidas).toEqual([
      { regra: 'semCelular', quantidade: 1 },
      { regra: 'inativa', quantidade: 1 },
      { regra: 'mei', quantidade: 1 },
      { regra: 'recebeuNosUltimos90Dias', quantidade: 1 },
      { regra: 'naoAceitouContato', quantidade: 1 },
    ]);

    const previa = await previaListaLimpa('conta-1', 'L1');
    expect(previa.limpas).toHaveLength(1200);
    expect(listas[0]?.prontas).toBe(previa.limpas.length);
    expect(
      banco.chamadas
        .filter((chamada) => chamada.acao === 'select')
        .every((chamada) => chamada.eq.conta_id === 'conta-1'),
    ).toBe(true);
  });

  it('lê os telefones compartilhados uma vez por pedido, não por Lista', async () => {
    const empresas = [empresa(1), empresa(2), empresa(3)];
    const banco = criarBanco({
      empresas,
      listas: [lista('L1', 'Uma'), lista('L2', 'Duas'), lista('L3', 'Três')],
      lista_empresas: [
        vinculo('L1', 'e-00001'),
        vinculo('L2', 'e-00002'),
        vinculo('L3', 'e-00003'),
      ],
      envios: [],
      nao_aceitou_contato: [],
    });
    estado.banco = banco;

    const listas = await listarListasDaConta('conta-1');

    expect(listas.every((item) => item.prontas === 1)).toBe(true);
    expect(banco.chamadas.filter((chamada) => chamada.tabela === 'envios')).toHaveLength(1);
    expect(
      banco.chamadas.filter((chamada) => chamada.tabela === 'nao_aceitou_contato'),
    ).toHaveLength(1);
  });
});

describe('criarListaUniao', () => {
  const tabelasBase = () => ({
    listas: [lista('L1', 'Uma'), lista('L2', 'Duas'), lista('L4', 'Outra', 'conta-2')],
    lista_empresas: [
      vinculo('L1', 'e1'),
      vinculo('L1', 'e2'),
      vinculo('L2', 'e2'),
      vinculo('L2', 'e3'),
      vinculo('L4', 'e4', 'conta-2'),
    ],
    empresas: [],
    envios: [],
    nao_aceitou_contato: [],
  });

  it('junta as Empresas distintas das Listas escolhidas', async () => {
    const banco = criarBanco(tabelasBase());
    estado.banco = banco;

    const criada = await criarListaUniao('conta-1', '  União  ', ['L1', 'L2', 'L1']);

    expect(criada.nome).toBe('União');
    expect(criada.quantidadeEmpresas).toBe(3);
    const novaLista = banco.tabelas.listas?.find((linha) => linha.id === criada.id);
    expect(novaLista).toMatchObject({ conta_id: 'conta-1', nome: 'União' });
    const ligadas = (banco.tabelas.lista_empresas ?? [])
      .filter((linha) => linha.lista_id === criada.id)
      .map((linha) => linha.empresa_id)
      .sort();
    expect(ligadas).toEqual(['e1', 'e2', 'e3']);
    expect(
      (banco.tabelas.lista_empresas ?? [])
        .filter((linha) => linha.lista_id === criada.id)
        .every((linha) => linha.conta_id === 'conta-1'),
    ).toBe(true);
  });

  it('recusa Lista de outra Conta sem criar nada', async () => {
    const banco = criarBanco(tabelasBase());
    estado.banco = banco;

    await expect(criarListaUniao('conta-1', 'União', ['L1', 'L4'])).rejects.toThrow(
      /não pertencem/,
    );
    expect(banco.tabelas.listas).toHaveLength(3);
    expect(banco.chamadas.filter((chamada) => chamada.acao === 'insert')).toHaveLength(0);
  });

  it('recusa nome vazio, nenhuma Lista e mais de 20 Listas sem consultar o banco', async () => {
    const banco = criarBanco(tabelasBase());
    estado.banco = banco;
    const vinteEUm = Array.from({ length: 21 }, (_, indice) => `L${indice + 1}`);

    await expect(criarListaUniao('conta-1', '   ', ['L1'])).rejects.toThrow(/nome/);
    await expect(criarListaUniao('conta-1', 'União', [])).rejects.toThrow(/ao menos uma/);
    await expect(criarListaUniao('conta-1', 'União', vinteEUm)).rejects.toThrow(/no máximo 20/);
    expect(banco.chamadas).toHaveLength(0);
  });

  it('não deixa Lista vazia para trás se gravar os vínculos falhar', async () => {
    const banco = criarBanco(tabelasBase(), { falharEm: 'lista_empresas:upsert' });
    estado.banco = banco;

    await expect(criarListaUniao('conta-1', 'Vazia', ['L1'])).rejects.toThrow(/falha simulada/);
    expect(banco.tabelas.listas?.some((linha) => linha.nome === 'Vazia')).toBe(false);
    expect(
      banco.chamadas.some(
        (chamada) => chamada.acao === 'delete' && chamada.eq.conta_id === 'conta-1',
      ),
    ).toBe(true);
  });
});

describe('respostas de gravação carregam o id da Lista nova', () => {
  it('salvarListaLimpa devolve o id da Lista nova e mantém todos os campos', async () => {
    const banco = criarBanco({
      empresas: [empresa(1), empresa(2, { celular: null })],
      listas: [lista('L-origem', 'Origem')],
      lista_empresas: [vinculo('L-origem', 'e-00001'), vinculo('L-origem', 'e-00002')],
      envios: [],
      nao_aceitou_contato: [],
    });
    estado.banco = banco;

    const resultado = await salvarListaLimpa('conta-1', 'L-origem', 'Limpa');

    expect(resultado.listaId).not.toBe('L-origem');
    expect(banco.tabelas.listas?.find((linha) => linha.id === resultado.listaId)).toMatchObject({
      nome: 'Limpa',
      conta_id: 'conta-1',
    });
    expect(resultado.nomeLista).toBe('Limpa');
    expect(resultado.totalNaLista).toBe(2);
    expect(resultado.limpas).toHaveLength(1);
    expect(resultado.removidasPorRegra).toHaveLength(6);
    expect(resultado.meiNaoChecado).toBe(0);
  });

  it('importarCsv devolve o id da Lista nova e mantém todos os campos', async () => {
    const banco = criarBanco({
      empresas: [],
      listas: [],
      lista_empresas: [],
      envios: [],
      nao_aceitou_contato: [],
    });
    estado.banco = banco;

    const resultado = await importarCsv(
      'conta-1',
      'Importada',
      'cnpj,razao_social,celular\n11222333000181,Empresa Nova,(11) 98765-4321\n',
    );

    expect(resultado.listaId).toBeTruthy();
    expect(banco.tabelas.listas?.find((linha) => linha.id === resultado.listaId)).toMatchObject({
      nome: 'Importada',
      conta_id: 'conta-1',
    });
    expect(resultado.nomeLista).toBe('Importada');
    expect(resultado.quantidadeImportada).toBe(1);
    expect(resultado.aceitas).toHaveLength(1);
    expect(resultado.recusadas).toHaveLength(0);
    expect(resultado.totalLinhas).toBe(1);
  });
});
