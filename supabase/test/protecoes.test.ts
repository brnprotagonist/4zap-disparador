import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarBancoMigrado, MIGRAR_TIMEOUT, registrarTrajetoriaNoDegrau250 } from './harness';

// Segunda-feira, 14/12/2026, 10h em Brasília (UTC-3).
const AGORA = '2026-12-14T13:00:00Z';
const UMA_HORA_ANTES = '2026-12-14T12:00:00Z';
const VINTE_E_CINCO_HORAS_ANTES = '2026-12-13T12:00:00Z';

interface Base {
  contaId: string;
  campanhaA: string;
  campanhaB: string;
}

async function criarBase(db: PGlite): Promise<Base> {
  const {
    rows: [base],
  } = await db.query<Base>(`
    with conta as (
      insert into public.contas (nome) values ('Cliente') returning id
    ),
    lista as (
      insert into public.listas (conta_id, nome) select id, 'Lista' from conta returning id
    ),
    modelo as (
      insert into public.modelos (conta_id, nome, categoria, status, imagem_url, legenda)
      select id, 'oferta', 'marketing', 'aprovado', 'https://exemplo.test/a.png',
        'Olá! Se não for do seu interesse, é só me avisar.'
      from conta
      returning id
    ),
    campanhas as (
      insert into public.campanhas (conta_id, nome, lista_id, modelo_id, quantidade, dias, empresas_por_dia)
      select conta.id, nomes.nome, lista.id, modelo.id, 250, 1, 250
      from conta, lista, modelo, (values ('A'), ('B')) as nomes (nome)
      returning id, nome, conta_id
    )
    select
      (select conta_id from campanhas limit 1) as "contaId",
      (select id from campanhas where nome = 'A') as "campanhaA",
      (select id from campanhas where nome = 'B') as "campanhaB"
  `);
  if (!base) throw new Error('base não criada');
  return base;
}

// Telefones `+5511<prefixo><n>`: prefixos diferentes nunca colidem.
async function criarEnvios(
  db: PGlite,
  base: Base,
  campanhaId: string,
  quantidade: number,
  prefixo: string,
  extra: { status?: string; enviadoEm?: string | null } = {},
): Promise<void> {
  await db.query(
    `insert into public.envios
       (conta_id, campanha_id, telefone_e164, agendado_para, status, enviado_em, atualizado_em,
        chave_idempotencia)
     select $1, $2, '+5511' || $3 || lpad(n::text, 7, '0'), '2026-12-14T12:00:00Z', $4, $5,
       coalesce($5, '2026-12-14T03:00:00Z'::timestamptz), gen_random_uuid()::text
     from generate_series(1, $6::integer) as n`,
    [
      base.contaId,
      campanhaId,
      prefixo,
      extra.status ?? 'na_fila',
      extra.enviadoEm ?? null,
      quantidade,
    ],
  );
}

async function reivindicar(db: PGlite, limite = 100): Promise<number> {
  const { rows } = await db.query('select * from public.claim_envios_vencidos($1, $2)', [
    limite,
    AGORA,
  ]);
  return rows.length;
}

async function contarStatus(db: PGlite, status: string): Promise<number> {
  const { rows } = await db.query<{ total: number }>(
    'select count(*)::integer as total from public.envios where status = $1',
    [status],
  );
  return rows[0]?.total ?? 0;
}

describe('limite da Meta: 250 telefones distintos por 24 horas na fila', () => {
  let db: PGlite;
  let base: Base;

  beforeAll(async () => {
    db = await criarBancoMigrado();
  }, MIGRAR_TIMEOUT);

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.exec('begin');
    base = await criarBase(db);
    await registrarTrajetoriaNoDegrau250(db, base.contaId);
  });

  afterEach(async () => {
    await db.exec('rollback');
  });

  it('com 249 já enviados nas últimas 24 horas, só 1 é reivindicado', async () => {
    await criarEnvios(db, base, base.campanhaA, 249, '91', {
      status: 'enviada',
      enviadoEm: UMA_HORA_ANTES,
    });
    await criarEnvios(db, base, base.campanhaB, 5, '92');

    expect(await reivindicar(db)).toBe(1);
    expect(await contarStatus(db, 'na_fila')).toBe(4);
    expect(await reivindicar(db)).toBe(0);
  });

  it('com duas campanhas, a soma das duas nunca passa de 250', async () => {
    await criarEnvios(db, base, base.campanhaA, 200, '91', {
      status: 'entregue',
      enviadoEm: UMA_HORA_ANTES,
    });
    await criarEnvios(db, base, base.campanhaA, 30, '92');
    await criarEnvios(db, base, base.campanhaB, 30, '93');

    expect(await reivindicar(db)).toBe(50);
    expect(await reivindicar(db)).toBe(0);
    expect(await contarStatus(db, 'na_fila')).toBe(10);
  });

  it('claims seguidos somam os `enviando` dos anteriores', async () => {
    await criarEnvios(db, base, base.campanhaA, 240, '91', {
      status: 'lida',
      enviadoEm: UMA_HORA_ANTES,
    });
    await criarEnvios(db, base, base.campanhaB, 20, '92');

    expect(await reivindicar(db, 6)).toBe(6);
    expect(await reivindicar(db, 6)).toBe(4);
    expect(await reivindicar(db, 6)).toBe(0);
  });

  it('enviando, respondida e incerto contam; falhou, cancelada e envios de 25 horas atrás não', async () => {
    await criarEnvios(db, base, base.campanhaA, 100, '81', {
      status: 'enviando',
      enviadoEm: null,
    });
    await db.query(`update public.envios set atualizado_em = $1 where status = 'enviando'`, [
      UMA_HORA_ANTES,
    ]);
    await criarEnvios(db, base, base.campanhaA, 100, '82', {
      status: 'respondida',
      enviadoEm: UMA_HORA_ANTES,
    });
    await criarEnvios(db, base, base.campanhaA, 48, '83', {
      status: 'incerto',
      enviadoEm: UMA_HORA_ANTES,
    });
    await criarEnvios(db, base, base.campanhaA, 50, '84', {
      status: 'falhou',
      enviadoEm: UMA_HORA_ANTES,
    });
    await criarEnvios(db, base, base.campanhaA, 50, '85', {
      status: 'cancelada',
      enviadoEm: UMA_HORA_ANTES,
    });
    await criarEnvios(db, base, base.campanhaA, 50, '86', {
      status: 'enviada',
      enviadoEm: VINTE_E_CINCO_HORAS_ANTES,
    });
    await criarEnvios(db, base, base.campanhaB, 10, '92');

    const { rows } = await db.query<{ total: number }>(
      'select public.contar_telefones_24h($1) as total',
      [AGORA],
    );
    expect(rows[0]?.total).toBe(248);
    expect(await reivindicar(db)).toBe(2);
  });

  it('com 250 já enviados nada sai e a fila fica intacta', async () => {
    await criarEnvios(db, base, base.campanhaA, 250, '91', {
      status: 'enviada',
      enviadoEm: UMA_HORA_ANTES,
    });
    await criarEnvios(db, base, base.campanhaB, 3, '92');

    expect(await reivindicar(db)).toBe(0);
    expect(await contarStatus(db, 'na_fila')).toBe(3);
  });

  it('campanha parada (qualidade vermelha) não é reivindicada', async () => {
    await criarEnvios(db, base, base.campanhaA, 3, '92');
    await db.query(`update public.campanhas set status = 'parada' where id = $1`, [
      base.campanhaA,
    ]);
    expect(await reivindicar(db)).toBe(0);
    expect(await contarStatus(db, 'na_fila')).toBe(3);
  });

  it('a qualidade do dia guarda a pior leitura e desconhecida não apaga a real', async () => {
    const registrar = (qualidade: string, agora: string) =>
      db.query('select public.registrar_qualidade_numero($1, $2, $3)', [
        base.contaId,
        qualidade,
        agora,
      ]);
    await registrar('verde', '2026-12-14T12:00:00Z');
    await registrar('amarela', '2026-12-14T13:00:00Z');
    await registrar('verde', '2026-12-14T14:00:00Z');
    await registrar('desconhecida', '2026-12-14T15:00:00Z');
    await registrar('vermelha', '2026-12-15T02:00:00Z');

    const { rows } = await db.query<{ dia: string; qualidade: string }>(
      `select to_char(dia, 'YYYY-MM-DD') as dia, qualidade
       from public.qualidade_numero_diaria where conta_id = $1 order by dia`,
      [base.contaId],
    );
    expect(rows).toEqual([
      { dia: '2026-12-14', qualidade: 'vermelha' },
    ]);
  });

  // O PGlite tem uma conexão só: a concorrência entre processadores da fila
  // não roda aqui. O que garante o limite entre claims simultâneos é o
  // advisory lock antes de qualquer leitura, então o teste confere o corpo.
  it('o claim serializa claims concorrentes: o advisory lock vem antes da contagem de 24 horas', async () => {
    const { rows } = await db.query<{ corpo: string }>(
      `select pg_get_functiondef(
         'public.claim_envios_vencidos(integer, timestamptz)'::regprocedure
       ) as corpo`,
    );
    const corpo = rows[0]?.corpo ?? '';
    const lock = corpo.search(/perform\s+pg_advisory_xact_lock\s*\(/i);
    expect(lock).toBeGreaterThan(-1);
    expect(lock).toBeLessThan(corpo.indexOf('public.contar_telefones_24h'));
    expect(lock).toBeLessThan(corpo.indexOf('from public.envios'));
  });

  it('anon e authenticated não executam as funções novas; service_role executa', async () => {
    const { rows } = await db.query<Record<string, boolean>>(`
      select
        has_function_privilege('anon', 'public.contar_telefones_24h(timestamptz)', 'execute') as anon_contar,
        has_function_privilege('authenticated', 'public.contar_telefones_24h(timestamptz)', 'execute') as auth_contar,
        has_function_privilege('anon', 'public.registrar_qualidade_numero(uuid, text, timestamptz)', 'execute') as anon_qualidade,
        has_function_privilege('authenticated', 'public.registrar_qualidade_numero(uuid, text, timestamptz)', 'execute') as auth_qualidade,
        has_function_privilege('authenticated', 'public.claim_envios_vencidos(integer, timestamptz)', 'execute') as auth_claim,
        has_function_privilege('service_role', 'public.contar_telefones_24h(timestamptz)', 'execute') as service_contar,
        has_function_privilege('service_role', 'public.registrar_qualidade_numero(uuid, text, timestamptz)', 'execute') as service_qualidade
    `);
    expect(rows[0]).toEqual({
      anon_contar: false,
      auth_contar: false,
      anon_qualidade: false,
      auth_qualidade: false,
      auth_claim: false,
      service_contar: true,
      service_qualidade: true,
    });
  });
});
