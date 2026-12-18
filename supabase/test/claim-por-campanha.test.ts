import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarBancoMigrado, MIGRAR_TIMEOUT, registrarTrajetoriaNoDegrau250 } from './harness';

// Segunda 14/12/2026 10h e terça 15/12/2026 10h em Brasília (UTC-3).
const SEGUNDA = '2026-12-14T13:00:00Z';
const TERCA = '2026-12-15T13:00:00Z';

async function criarConta(db: PGlite): Promise<{ contaId: string; modeloId: string; listaId: string }> {
  const {
    rows: [base],
  } = await db.query<{ contaId: string; modeloId: string; listaId: string }>(`
    with conta as (insert into public.contas (nome) values ('Cliente') returning id),
    lista as (
      insert into public.listas (conta_id, nome) select id, 'Lista' from conta returning id
    ),
    modelo as (
      insert into public.modelos (conta_id, nome, categoria, status, imagem_url, legenda)
      select id, 'oferta', 'marketing', 'aprovado', 'https://exemplo.test/a.png',
        'Olá! Se não for do seu interesse, é só me avisar.'
      from conta returning id
    )
    select conta.id as "contaId", modelo.id as "modeloId", lista.id as "listaId"
    from conta, lista, modelo
  `);
  if (!base) throw new Error('conta não criada');
  await registrarTrajetoriaNoDegrau250(db, base.contaId);
  return base;
}

async function criarCampanha(
  db: PGlite,
  base: { contaId: string; modeloId: string; listaId: string },
  nome: string,
  empresasPorDia: number,
  vencidos: number,
  prefixo: string,
): Promise<string> {
  const {
    rows: [campanha],
  } = await db.query<{ id: string }>(
    `insert into public.campanhas
       (conta_id, nome, lista_id, modelo_id, quantidade, dias, empresas_por_dia)
     values ($1, $2, $3, $4, 250, 5, $5) returning id`,
    [base.contaId, nome, base.listaId, base.modeloId, empresasPorDia],
  );
  if (!campanha) throw new Error('campanha não criada');
  await db.query(
    `insert into public.envios
       (conta_id, campanha_id, telefone_e164, agendado_para, chave_idempotencia)
     select $1, $2, '+5511' || $3 || lpad(n::text, 7, '0'), '2026-12-11T12:00:00Z',
       gen_random_uuid()::text
     from generate_series(1, $4::integer) as n`,
    [base.contaId, campanha.id, prefixo, vencidos],
  );
  return campanha.id;
}

async function reivindicar(
  db: PGlite,
  agora: string,
): Promise<{ campanha_id: string }[]> {
  const { rows } = await db.query<{ campanha_id: string }>(
    'select * from public.claim_envios_vencidos(100, $1)',
    [agora],
  );
  return rows;
}

async function contarPorStatus(db: PGlite, campanhaId: string, status: string): Promise<number> {
  const { rows } = await db.query<{ total: number }>(
    'select count(*)::integer as total from public.envios where campanha_id = $1 and status = $2',
    [campanhaId, status],
  );
  return rows[0]?.total ?? 0;
}

describe('o claim respeita empresas_por_dia de cada campanha', () => {
  let db: PGlite;
  let base: Awaited<ReturnType<typeof criarConta>>;

  beforeAll(async () => {
    db = await criarBancoMigrado();
  }, MIGRAR_TIMEOUT);

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.exec('begin');
    base = await criarConta(db);
  });

  afterEach(async () => {
    await db.exec('rollback');
  });

  it('com 2 por dia e 5 vencidos, o dia libera 2 e os 3 restantes seguem na fila', async () => {
    const campanha = await criarCampanha(db, base, 'A', 2, 5, '91');

    expect(await reivindicar(db, SEGUNDA)).toHaveLength(2);
    expect(await reivindicar(db, '2026-12-14T19:00:00Z')).toHaveLength(0);
    expect(await contarPorStatus(db, campanha, 'na_fila')).toBe(3);
    expect(await contarPorStatus(db, campanha, 'cancelada')).toBe(0);
  });

  it('no dia útil seguinte, dentro da janela, libera mais 2', async () => {
    const campanha = await criarCampanha(db, base, 'A', 2, 5, '91');

    expect(await reivindicar(db, SEGUNDA)).toHaveLength(2);
    expect(await reivindicar(db, TERCA)).toHaveLength(2);
    expect(await reivindicar(db, '2026-12-15T19:00:00Z')).toHaveLength(0);
    expect(await contarPorStatus(db, campanha, 'na_fila')).toBe(1);
  });

  it('o dia é o de São Paulo: envio das 23h30 do dia anterior não conta no dia seguinte', async () => {
    const campanha = await criarCampanha(db, base, 'A', 2, 1, '91');
    await db.query(
      `insert into public.envios
         (conta_id, campanha_id, telefone_e164, agendado_para, status, enviado_em, chave_idempotencia)
       select $1, $2, '+551192' || lpad(n::text, 7, '0'), '2026-12-11T12:00:00Z', 'enviada',
         '2026-12-15T02:30:00Z', gen_random_uuid()::text
       from generate_series(1, 2) as n`,
      [base.contaId, campanha],
    );

    expect(await reivindicar(db, TERCA)).toHaveLength(1);
  });

  it('o teto de uma campanha não consome o da outra, e o atraso grande de uma não trava a outra', async () => {
    const a = await criarCampanha(db, base, 'A', 2, 150, '91');
    const b = await criarCampanha(db, base, 'B', 3, 5, '92');

    const liberados = await reivindicar(db, SEGUNDA);
    expect(liberados.filter((l) => l.campanha_id === a)).toHaveLength(2);
    expect(liberados.filter((l) => l.campanha_id === b)).toHaveLength(3);
    expect(await reivindicar(db, '2026-12-14T19:00:00Z')).toHaveLength(0);
  });
});
