import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  criarBancoMigrado,
  MIGRAR_TIMEOUT,
  registrarTrajetoriaNoDegrau250,
} from '../supabase/test/harness';
import {
  montarSeed,
  ORDEM_EXCLUSAO,
  PADRAO_TELEFONE_FICTICIO,
  TABELAS_SEED,
  telefoneFicticio,
} from './verify-painel-dados.mjs';

type Linha = Record<string, unknown>;

interface Seed {
  contaId: string;
  empresas: Linha[];
  listas: Linha[];
  lista_empresas: Linha[];
  modelos: Linha[];
  campanhas: Linha[];
  envios: Linha[];
  respostas: Linha[];
  nao_aceitou_contato: Linha[];
}

const CONTA = '11111111-1111-4111-8111-111111111111';
const OUTRA_CONTA = '22222222-2222-4222-8222-222222222222';
const AGORA = new Date('2026-12-28T15:00:00.000Z');
const FIM_LEGENDA = 'Se não for do seu interesse, é só me avisar.';
const STATUS_ENVIO = [
  'na_fila',
  'enviando',
  'enviada',
  'entregue',
  'lida',
  'respondida',
  'falhou',
  'cancelada',
  'incerto',
];

function semear(contaId: string, now: Date = AGORA): Seed {
  return montarSeed(contaId, now) as unknown as Seed;
}

function linhasDe(seed: Seed, tabela: string): Linha[] {
  return (seed as unknown as Record<string, Linha[]>)[tabela] ?? [];
}

describe('montarSeed (dados fictícios da verify-painel)', () => {
  it('é pura e determinística para o mesmo (contaId, now)', () => {
    const now = new Date(AGORA.getTime());
    const a = montarSeed(CONTA, now);
    const b = montarSeed(CONTA, new Date(AGORA.getTime()));
    expect(a).toEqual(b);
    expect(now.toISOString()).toBe(AGORA.toISOString());
    expect(montarSeed(OUTRA_CONTA, now)).not.toEqual(a);
  });

  it('nenhuma Campanha é ativa e na_fila só existe na pausada', () => {
    const seed = semear(CONTA);
    expect(seed.campanhas.map((campanha) => campanha.status).sort()).toEqual([
      'concluida',
      'pausada',
    ]);
    const statusPorCampanha = new Map(seed.campanhas.map((c) => [c.id, c.status]));
    for (const campanha of seed.campanhas) {
      expect(campanha.status).not.toBe('ativa');
    }
    for (const envio of seed.envios) {
      const statusCampanha = statusPorCampanha.get(envio.campanha_id);
      expect(statusCampanha).toBeDefined();
      expect(statusCampanha).not.toBe('ativa');
      if (envio.status === 'na_fila') expect(statusCampanha).toBe('pausada');
    }
    const pausada = seed.campanhas.find((campanha) => campanha.status === 'pausada');
    expect(String(pausada?.aviso_pausa).length).toBeGreaterThan(0);
  });

  it('toda linha de toda tabela carrega o contaId', () => {
    const seed = semear(CONTA);
    for (const tabela of TABELAS_SEED) {
      const linhas = linhasDe(seed, tabela);
      expect(linhas.length, tabela).toBeGreaterThan(0);
      for (const linha of linhas) expect(linha.conta_id, tabela).toBe(CONTA);
    }
  });

  it('todo telefone segue o padrão fictício +55119000000NN', () => {
    const seed = semear(CONTA);
    const telefones = [
      ...seed.empresas.map((empresa) => empresa.celular),
      ...seed.envios.map((envio) => envio.telefone_e164),
      ...seed.respostas.map((resposta) => resposta.telefone_e164),
      ...seed.nao_aceitou_contato.map((bloqueado) => bloqueado.telefone_e164),
    ];
    expect(telefones.length).toBeGreaterThanOrEqual(19);
    for (const telefone of telefones) {
      expect(telefone).toMatch(PADRAO_TELEFONE_FICTICIO);
      expect(telefone).toMatch(/^\+55[1-9][0-9]9[0-9]{8}$/);
    }
    expect(telefoneFicticio(1)).toBe('+5511900000001');
  });

  it('tem as quantidades, status e colunas pedidas pela tarefa', () => {
    const seed = semear(CONTA);

    expect(seed.empresas).toHaveLength(8);
    expect(new Set(seed.empresas.map((empresa) => empresa.cnpj)).size).toBe(8);
    for (const empresa of seed.empresas) {
      expect(String(empresa.nome_fantasia)).toMatch(/^Padaria Exemplo \d+$/);
      expect(String(empresa.cnpj)).toMatch(/^\d{14}$/);
    }

    expect(seed.listas).toHaveLength(2);
    expect(seed.lista_empresas.length).toBeGreaterThanOrEqual(2);
    const listasIds = new Set(seed.listas.map((lista) => lista.id));
    const empresasIds = new Set(seed.empresas.map((empresa) => empresa.id));
    for (const vinculo of seed.lista_empresas) {
      expect(listasIds.has(vinculo.lista_id)).toBe(true);
      expect(empresasIds.has(vinculo.empresa_id)).toBe(true);
    }
    for (const lista of seed.listas) {
      expect(seed.lista_empresas.some((vinculo) => vinculo.lista_id === lista.id)).toBe(true);
    }

    expect(seed.modelos).toHaveLength(3);
    const aprovados = seed.modelos.filter((modelo) => modelo.status === 'aprovado');
    expect(aprovados.map((modelo) => modelo.categoria).sort()).toEqual(['marketing', 'utilidade']);
    expect(seed.modelos.filter((modelo) => modelo.status === 'pendente')).toHaveLength(1);
    for (const modelo of seed.modelos) {
      expect(String(modelo.legenda).endsWith(FIM_LEGENDA)).toBe(true);
    }

    const statusEnvios = new Set(seed.envios.map((envio) => envio.status));
    for (const status of ['entregue', 'lida', 'respondida', 'falhou', 'incerto', 'na_fila']) {
      expect(statusEnvios.has(status), status).toBe(true);
    }
    for (const envio of seed.envios) {
      expect(STATUS_ENVIO).toContain(envio.status);
      expect(new Set(seed.envios.map((e) => e.chave_idempotencia)).size).toBe(seed.envios.length);
    }
    const bloqueadoTelefone = seed.nao_aceitou_contato[0]?.telefone_e164;
    for (const envio of seed.envios.filter((e) => e.status === 'na_fila')) {
      expect(envio.telefone_e164).not.toBe(bloqueadoTelefone);
    }

    expect(seed.respostas).toHaveLength(3);
    expect(seed.respostas.filter((resposta) => resposta.lida_em === null)).toHaveLength(2);
    expect(seed.respostas.filter((resposta) => resposta.lida_em !== null)).toHaveLength(1);
    expect(seed.respostas.some((resposta) => resposta.texto === 'sair')).toBe(true);
    for (const resposta of seed.respostas) expect(resposta).toHaveProperty('lida_em');

    expect(seed.nao_aceitou_contato).toHaveLength(1);
    expect(String(seed.nao_aceitou_contato[0]?.motivo).length).toBeGreaterThan(0);

    expect([...ORDEM_EXCLUSAO].sort()).toEqual([...TABELAS_SEED].sort());
  });

  it('datas ficam perto de now, para as métricas de hoje não nascerem vazias', () => {
    const seed = semear(CONTA, AGORA);
    const limites = 24 * 60 * 60 * 1000;
    const datas = [
      ...seed.envios.map((envio) => envio.enviado_em).filter((valor) => valor !== null),
      ...seed.respostas.map((resposta) => resposta.recebida_em),
    ];
    expect(datas.length).toBeGreaterThan(0);
    for (const data of datas) {
      expect(Number.isNaN(Date.parse(String(data)))).toBe(false);
      expect(Math.abs(Date.parse(String(data)) - AGORA.getTime())).toBeLessThanOrEqual(limites);
    }
  });
});

describe('seed nas migrations reais (PGlite)', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await criarBancoMigrado();
  }, MIGRAR_TIMEOUT);

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.exec('begin');
  });

  afterEach(async () => {
    await db.exec('rollback');
  });

  async function inserirConta(nome: string): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      'insert into public.contas (nome) values ($1) returning id',
      [nome],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error('conta não criada');
    return id;
  }

  async function inserirSeed(seed: Seed): Promise<void> {
    for (const tabela of TABELAS_SEED) {
      for (const linha of linhasDe(seed, tabela)) {
        const colunas = Object.keys(linha);
        const valores = Object.values(linha);
        const parametros = colunas.map((_, indice) => `$${indice + 1}`).join(', ');
        await db.query(
          `insert into public.${tabela} (${colunas.join(', ')}) values (${parametros})`,
          valores,
        );
      }
    }
  }

  async function contar(contaId: string, tabela: string): Promise<number> {
    const { rows } = await db.query<{ total: number }>(
      `select count(*)::integer as total from public.${tabela} where conta_id = $1`,
      [contaId],
    );
    return rows[0]?.total ?? -1;
  }

  it('insere todas as linhas nas colunas e valores aceitos pelas migrations', async () => {
    const contaId = await inserirConta('Verify Painel Seed');
    const seed = semear(contaId);
    await inserirSeed(seed);

    for (const tabela of TABELAS_SEED) {
      expect(await contar(contaId, tabela), tabela).toBe(linhasDe(seed, tabela).length);
    }
    const campanhas = await db.query<{ status: string }>(
      'select status from public.campanhas where conta_id = $1 order by status',
      [contaId],
    );
    expect(campanhas.rows.map((linha) => linha.status)).toEqual(['concluida', 'pausada']);
    const respostas = await db.query<{ lida_em: string | null }>(
      'select lida_em from public.respostas where conta_id = $1',
      [contaId],
    );
    expect(respostas.rows.filter((linha) => linha.lida_em === null)).toHaveLength(2);
  });

  it('a fila não reivindica nenhum Envio semeado, mesmo com aquecimento no Degrau 250', async () => {
    const contaId = await inserirConta('Verify Painel Fila');
    const seed = semear(contaId);
    await inserirSeed(seed);
    await registrarTrajetoriaNoDegrau250(db, contaId);

    const { rows } = await db.query<{ envio_id: string }>(
      `select envio_id from public.claim_envios_vencidos(100, '2026-12-28T15:00:00Z')`,
    );
    expect(rows).toEqual([]);
    const { rows: naFila } = await db.query<{ status: string }>(
      `select status from public.envios where conta_id = $1 and status = 'na_fila'`,
      [contaId],
    );
    expect(naFila).toHaveLength(2);
  });

  it('exclui na ORDEM_EXCLUSAO só a Conta pedida, sem sobrar linha', async () => {
    const contaA = await inserirConta('Verify Painel A');
    const contaB = await inserirConta('Verify Painel B');
    const seedA = semear(contaA);
    const seedB = semear(contaB);
    await inserirSeed(seedA);
    await inserirSeed(seedB);

    for (const tabela of ORDEM_EXCLUSAO) {
      await db.query(`delete from public.${tabela} where conta_id = $1`, [contaA]);
    }
    await db.query('delete from public.contas where id = $1', [contaA]);

    for (const tabela of TABELAS_SEED) {
      expect(await contar(contaA, tabela), `A/${tabela}`).toBe(0);
      expect(await contar(contaB, tabela), `B/${tabela}`).toBe(linhasDe(seedB, tabela).length);
    }
    const { rows: contasA } = await db.query('select id from public.contas where id = $1', [
      contaA,
    ]);
    expect(contasA).toEqual([]);
  });
});
