import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarBancoMigrado, MIGRAR_TIMEOUT, registrarTrajetoriaNoDegrau250 } from './harness';

// Segunda-feira, 14/12/2026, 10h em Brasília (UTC-3).
const DENTRO_DA_JANELA = '2026-12-14T13:00:00Z';
const TELEFONE = '+5511999990001';
const OUTRO_TELEFONE = '+5511999990002';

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
      select conta.id, nomes.nome, lista.id, modelo.id, 10, 1, 250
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

async function criarEnvio(
  db: PGlite,
  base: Base,
  campanhaId: string,
  telefone: string,
  extra: { status?: string; enviadoEm?: string; agendadoPara?: string } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.envios
       (conta_id, campanha_id, telefone_e164, agendado_para, status, enviado_em, chave_idempotencia)
     values ($1, $2, $3, $4, $5, $6, gen_random_uuid()::text)
     returning id`,
    [
      base.contaId,
      campanhaId,
      telefone,
      extra.agendadoPara ?? '2026-12-14T03:00:00Z',
      extra.status ?? 'na_fila',
      extra.enviadoEm ?? null,
    ],
  );
  return rows[0]!.id;
}

async function reivindicar(db: PGlite, agora = DENTRO_DA_JANELA): Promise<string[]> {
  const { rows } = await db.query<{ envio_id: string }>(
    'select envio_id from public.claim_envios_vencidos(100, $1)',
    [agora],
  );
  return rows.map((linha) => linha.envio_id);
}

async function statusDe(db: PGlite, envioId: string): Promise<string | undefined> {
  const { rows } = await db.query<{ status: string }>(
    'select status from public.envios where id = $1',
    [envioId],
  );
  return rows[0]?.status;
}

describe('claim_envios_vencidos: única porta de saída da fila', () => {
  let db: PGlite;
  let base: Base;

  beforeAll(async () => {
    db = await criarBancoMigrado();
  }, MIGRAR_TIMEOUT);

  afterAll(async () => {
    await db.close();
  });

  // Cada teste roda numa transação desfeita no fim: o banco migrado é um só.
  beforeEach(async () => {
    await db.exec('begin');
    base = await criarBase(db);
    await registrarTrajetoriaNoDegrau250(db, base.contaId);
  });

  afterEach(async () => {
    await db.exec('rollback');
  });

  it('anon e authenticated não executam o claim nem o disparo; service_role executa', async () => {
    const { rows } = await db.query<Record<string, boolean>>(`
      select
        has_function_privilege('anon', 'public.claim_envios_vencidos(integer, timestamptz)', 'execute') as anon_claim,
        has_function_privilege('authenticated', 'public.claim_envios_vencidos(integer, timestamptz)', 'execute') as auth_claim,
        has_function_privilege('anon', 'public.disparar_fila_painel()', 'execute') as anon_disparo,
        has_function_privilege('authenticated', 'public.disparar_fila_painel()', 'execute') as auth_disparo,
        has_function_privilege('service_role', 'public.claim_envios_vencidos(integer, timestamptz)', 'execute') as service_claim
    `);
    expect(rows[0]).toEqual({
      anon_claim: false,
      auth_claim: false,
      anon_disparo: false,
      auth_disparo: false,
      service_claim: true,
    });
  });

  it('reivindica no máximo 100 envios por chamada', async () => {
    await db.query(
      `insert into public.envios (conta_id, campanha_id, telefone_e164, agendado_para, chave_idempotencia)
       select $1, $2, '+55119' || lpad(n::text, 8, '0'), '2026-12-14T12:00:00Z', 'k' || n
       from generate_series(1, 120) as n`,
      [base.contaId, base.campanhaA],
    );
    const { rows } = await db.query('select * from public.claim_envios_vencidos(1000, $1)', [
      DENTRO_DA_JANELA,
    ]);
    expect(rows).toHaveLength(100);
  });

  it('não devolve envio de telefone em "não aceitou contato" e o marca cancelada', async () => {
    const bloqueado = await criarEnvio(db, base, base.campanhaA, TELEFONE);
    const livre = await criarEnvio(db, base, base.campanhaA, OUTRO_TELEFONE);
    // Entrada antiga, anterior ao envio: o trigger não a vê, o claim sim.
    await db.query('alter table public.nao_aceitou_contato disable trigger user');
    await db.query(
      'insert into public.nao_aceitou_contato (conta_id, telefone_e164) values ($1, $2)',
      [base.contaId, TELEFONE],
    );
    await db.query('alter table public.nao_aceitou_contato enable trigger user');

    expect(await reivindicar(db)).toEqual([livre]);
    expect(await statusDe(db, bloqueado)).toBe('cancelada');
  });

  it('entrar em "não aceitou contato" cancela os envios na fila daquele telefone', async () => {
    const naFila = await criarEnvio(db, base, base.campanhaA, TELEFONE);
    const jaEnviado = await criarEnvio(db, base, base.campanhaB, TELEFONE, {
      status: 'enviada',
      enviadoEm: '2026-12-10T12:00:00Z',
    });
    const outro = await criarEnvio(db, base, base.campanhaA, OUTRO_TELEFONE);

    await db.query(
      'insert into public.nao_aceitou_contato (conta_id, telefone_e164) values ($1, $2)',
      [base.contaId, TELEFONE],
    );

    expect(await statusDe(db, naFila)).toBe('cancelada');
    expect(await statusDe(db, jaEnviado)).toBe('enviada');
    expect(await statusDe(db, outro)).toBe('na_fila');
  });

  it.each([
    ['sábado, 10h', '2026-12-19T13:00:00Z'],
    ['domingo, 10h', '2026-12-20T13:00:00Z'],
    ['segunda, 8h59', '2026-12-14T11:59:00Z'],
    ['segunda, 17h', '2026-12-14T20:00:00Z'],
  ])('fora da janela (%s) não reivindica nada', async (_rotulo, agora) => {
    void _rotulo;
    const envio = await criarEnvio(db, base, base.campanhaA, TELEFONE);
    expect(await reivindicar(db, agora)).toEqual([]);
    expect(await statusDe(db, envio)).toBe('na_fila');
  });

  it.each([
    ['segunda, 9h', '2026-12-14T12:00:00Z'],
    ['sexta, 16h59', '2026-12-18T19:59:00Z'],
  ])('dentro da janela (%s) reivindica', async (_rotulo, agora) => {
    void _rotulo;
    const envio = await criarEnvio(db, base, base.campanhaA, TELEFONE);
    expect(await reivindicar(db, agora)).toEqual([envio]);
    expect(await statusDe(db, envio)).toBe('enviando');
  });

  it('cancela telefone que já recebeu de outra campanha nos últimos 90 dias', async () => {
    await criarEnvio(db, base, base.campanhaA, TELEFONE, {
      status: 'entregue',
      enviadoEm: '2026-11-01T12:00:00Z',
    });
    const repetido = await criarEnvio(db, base, base.campanhaB, TELEFONE);
    const novo = await criarEnvio(db, base, base.campanhaB, OUTRO_TELEFONE);

    expect(await reivindicar(db)).toEqual([novo]);
    expect(await statusDe(db, repetido)).toBe('cancelada');
  });

  it('libera telefone cujo último envio de outra campanha passou dos 90 dias', async () => {
    await criarEnvio(db, base, base.campanhaA, TELEFONE, {
      status: 'lida',
      enviadoEm: '2026-09-01T12:00:00Z',
    });
    const envio = await criarEnvio(db, base, base.campanhaB, TELEFONE);
    expect(await reivindicar(db)).toEqual([envio]);
  });

  it('no mesmo lote sai um envio por telefone; o da outra campanha cai na rodada seguinte', async () => {
    const primeiro = await criarEnvio(db, base, base.campanhaA, TELEFONE, {
      agendadoPara: '2026-12-14T12:00:00Z',
    });
    const segundo = await criarEnvio(db, base, base.campanhaB, TELEFONE, {
      agendadoPara: '2026-12-14T12:01:00Z',
    });

    expect(await reivindicar(db)).toEqual([primeiro]);
    expect(await reivindicar(db)).toEqual([]);
    expect(await statusDe(db, segundo)).toBe('cancelada');
  });
});
