import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoMigrado, MIGRAR_TIMEOUT } from './harness';

// Segunda-feira, 14/12/2026, 10h em Brasília (UTC-3).
const AGORA = '2026-12-14T13:00:00Z';
const UMA_HORA_ANTES = '2026-12-14T12:00:00Z';

interface Base {
  contaId: string;
  campanhaId: string;
}

async function criarBase(db: PGlite, nome = 'Cliente'): Promise<Base> {
  const {
    rows: [base],
  } = await db.query<Base>(
    `
    with conta as (
      insert into public.contas (nome) values ($1) returning id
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
    campanha as (
      insert into public.campanhas (conta_id, nome, lista_id, modelo_id, quantidade, dias, empresas_por_dia)
      select conta.id, 'A', lista.id, modelo.id, 250, 1, 250
      from conta, lista, modelo
      returning id, conta_id
    )
    select conta_id as "contaId", id as "campanhaId" from campanha
  `,
    [nome],
  );
  if (!base) throw new Error('base não criada');
  return base;
}

async function criarEnvios(
  db: PGlite,
  base: Base,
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
      base.campanhaId,
      prefixo,
      extra.status ?? 'na_fila',
      extra.enviadoEm ?? null,
      quantidade,
    ],
  );
}

async function registrarTrajetoria(db: PGlite, contaId: string, limiteDiario: number) {
  await db.query(
    `insert into public.aquecimento_numero
       (conta_id, resposta_conexao, origem, inicio, degrau, degrau_desde, limite_diario)
     values ($1, 'novo', 'novo', '2026-12-01', 30, '2026-12-11', $2)`,
    [contaId, limiteDiario],
  );
}

async function reivindicar(db: PGlite, limite = 100): Promise<number> {
  const { rows } = await db.query('select * from public.claim_envios_vencidos($1, $2)', [
    limite,
    AGORA,
  ]);
  return rows.length;
}

describe('trajetória de aquecimento: a fila nunca passa do Degrau atual', () => {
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
  });

  afterEach(async () => {
    await db.exec('rollback');
  });

  it('no Degrau de 30, com 20 já enviados nas últimas 24 horas, só 10 saem', async () => {
    await registrarTrajetoria(db, base.contaId, 30);
    await criarEnvios(db, base, 20, '91', { status: 'enviada', enviadoEm: UMA_HORA_ANTES });
    await criarEnvios(db, base, 50, '92');

    expect(await reivindicar(db)).toBe(10);
    expect(await reivindicar(db)).toBe(0);
  });

  it('no Degrau de 60, um lote de 100 na fila libera só 60', async () => {
    await registrarTrajetoria(db, base.contaId, 60);
    await criarEnvios(db, base, 100, '92');

    expect(await reivindicar(db)).toBe(60);
  });

  it('limite 0 (antes do primeiro disparo ou com vermelha) não libera nada', async () => {
    await registrarTrajetoria(db, base.contaId, 0);
    await criarEnvios(db, base, 5, '92');

    expect(await reivindicar(db)).toBe(0);
    const { rows } = await db.query<{ total: number }>(
      `select count(*)::integer as total from public.envios where status = 'na_fila'`,
    );
    expect(rows[0]?.total).toBe(5);
  });

  it('com duas Contas no mesmo Número, vale o menor limite', async () => {
    const outra = await criarBase(db, 'Outra');
    await registrarTrajetoria(db, base.contaId, 120);
    await registrarTrajetoria(db, outra.contaId, 30);
    await criarEnvios(db, base, 50, '92');

    expect(await reivindicar(db)).toBe(30);
  });

  it('sem trajetória registrada (pergunta da conexão sem resposta), a fila não libera nada', async () => {
    await criarEnvios(db, base, 5, '92');

    const { rows } = await db.query<{ limite: number }>(
      'select public.limite_aquecimento() as limite',
    );
    expect(rows[0]?.limite).toBe(0);
    expect(await reivindicar(db)).toBe(0);
    const fila = await db.query<{ total: number }>(
      `select count(*)::integer as total from public.envios where status = 'na_fila'`,
    );
    expect(fila.rows[0]?.total).toBe(5);
  });

  it('o limite diário nunca passa de 250 e o Degrau só aceita 30, 60, 120 e 250', async () => {
    await db.exec('savepoint s');
    await expect(registrarTrajetoria(db, base.contaId, 251)).rejects.toThrow(/check/);
    await db.exec('rollback to savepoint s');
    await expect(
      db.query(
        `insert into public.aquecimento_numero
           (conta_id, resposta_conexao, origem, inicio, degrau, degrau_desde)
         values ($1, 'novo', 'novo', '2026-12-01', 90, '2026-12-11')`,
        [base.contaId],
      ),
    ).rejects.toThrow(/check/);
    await db.exec('rollback to savepoint s');
  });
});

describe('aquecimento_numero: RLS e permissões', () => {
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

  it('cada usuário lê só a trajetória da própria Conta e não escreve nela', async () => {
    const minha = await criarBase(db, 'Minha');
    const outra = await criarBase(db, 'Outra');
    await registrarTrajetoria(db, minha.contaId, 30);
    await registrarTrajetoria(db, outra.contaId, 60);
    const userId = '00000000-0000-0000-0000-0000000000aa';
    await db.query('insert into auth.users (id) values ($1)', [userId]);
    await db.query('insert into public.conta_usuarios (conta_id, user_id) values ($1, $2)', [
      minha.contaId,
      userId,
    ]);

    const visiveis = await comoUsuario(db, 'authenticated', userId, async () => {
      const { rows } = await db.query<{ conta_id: string }>(
        'select conta_id from public.aquecimento_numero',
      );
      return rows.map((linha) => linha.conta_id);
    });
    expect(visiveis).toEqual([minha.contaId]);

    await expect(
      comoUsuario(db, 'authenticated', userId, () =>
        db.query('update public.aquecimento_numero set limite_diario = 250'),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      comoUsuario(db, 'authenticated', userId, () =>
        db.query('select public.limite_aquecimento()'),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      comoUsuario(db, 'authenticated', userId, () =>
        db.query('select * from public.claim_envios_vencidos(10, now())'),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      comoUsuario(db, 'anon', null, () => db.query('select * from public.aquecimento_numero')),
    ).rejects.toThrow(/permission denied/);
  });
});
