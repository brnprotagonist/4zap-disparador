import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarBancoMigrado, MIGRAR_TIMEOUT, registrarTrajetoriaNoDegrau250 } from './harness';

// Segunda 14/12/2026 10h em Brasília (UTC-3).
const SEGUNDA = '2026-12-14T13:00:00Z';

type Base = { contaId: string; listaId: string };

async function criarConta(db: PGlite): Promise<Base> {
  const {
    rows: [base],
  } = await db.query<Base>(`
    with conta as (insert into public.contas (nome) values ('Cliente') returning id),
    lista as (
      insert into public.listas (conta_id, nome) select id, 'Lista' from conta returning id
    )
    select conta.id as "contaId", lista.id as "listaId" from conta, lista
  `);
  if (!base) throw new Error('conta não criada');
  await registrarTrajetoriaNoDegrau250(db, base.contaId);
  return base;
}

async function criarModelo(db: PGlite, base: Base, nome: string, status: string): Promise<string> {
  const {
    rows: [modelo],
  } = await db.query<{ id: string }>(
    `insert into public.modelos (conta_id, nome, categoria, status, imagem_url, legenda)
     values ($1, $2, 'marketing', $3, 'https://exemplo.test/a.png',
       'Olá! Se não for do seu interesse, é só me avisar.')
     returning id`,
    [base.contaId, nome, status],
  );
  if (!modelo) throw new Error('modelo não criado');
  return modelo.id;
}

async function criarCampanha(
  db: PGlite,
  base: Base,
  modeloId: string,
  nome: string,
  telefones: string[],
): Promise<string> {
  const {
    rows: [campanha],
  } = await db.query<{ id: string }>(
    `insert into public.campanhas
       (conta_id, nome, lista_id, modelo_id, quantidade, dias, empresas_por_dia)
     values ($1, $2, $3, $4, 250, 5, 50) returning id`,
    [base.contaId, nome, base.listaId, modeloId],
  );
  if (!campanha) throw new Error('campanha não criada');
  for (const telefone of telefones) {
    await db.query(
      `insert into public.envios
         (conta_id, campanha_id, telefone_e164, agendado_para, chave_idempotencia)
       values ($1, $2, $3, '2026-12-11T12:00:00Z', gen_random_uuid()::text)`,
      [base.contaId, campanha.id, telefone],
    );
  }
  return campanha.id;
}

async function reivindicar(db: PGlite): Promise<{ campanha_id: string }[]> {
  const { rows } = await db.query<{ campanha_id: string }>(
    'select * from public.claim_envios_vencidos(100, $1)',
    [SEGUNDA],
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

async function mudarStatus(db: PGlite, modeloId: string, status: string): Promise<void> {
  await db.query('update public.modelos set status = $2 where id = $1', [modeloId, status]);
}

const TELEFONES_A = ['+5511910000001', '+5511910000002', '+5511910000003'];
const TELEFONES_B = ['+5511920000001', '+5511920000002'];

describe('o claim só libera envio de Modelo aprovado', () => {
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
    base = await criarConta(db);
  });

  afterEach(async () => {
    await db.exec('rollback');
  });

  it.each(['desconhecido', 'pendente', 'reprovado'])(
    'com o Modelo em %s, nada da campanha sai, as linhas seguem na_fila e a outra campanha sai',
    async (status) => {
      const modeloA = await criarModelo(db, base, 'preso', status);
      const modeloB = await criarModelo(db, base, 'ok', 'aprovado');
      const a = await criarCampanha(db, base, modeloA, 'A', TELEFONES_A);
      const b = await criarCampanha(db, base, modeloB, 'B', TELEFONES_B);

      const liberados = await reivindicar(db);

      expect(liberados.filter((l) => l.campanha_id === a)).toHaveLength(0);
      expect(liberados.filter((l) => l.campanha_id === b)).toHaveLength(TELEFONES_B.length);
      expect(await contarPorStatus(db, a, 'na_fila')).toBe(TELEFONES_A.length);
      expect(await contarPorStatus(db, a, 'cancelada')).toBe(0);
    },
  );

  it('quando o Modelo volta a aprovado, o claim libera os envios', async () => {
    const modelo = await criarModelo(db, base, 'volta', 'desconhecido');
    const a = await criarCampanha(db, base, modelo, 'A', TELEFONES_A);

    expect(await reivindicar(db)).toHaveLength(0);

    await mudarStatus(db, modelo, 'aprovado');

    const liberados = await reivindicar(db);
    expect(liberados.filter((l) => l.campanha_id === a)).toHaveLength(TELEFONES_A.length);
    expect(await contarPorStatus(db, a, 'na_fila')).toBe(0);
  });

  it('Modelo não aprovado não deixa a regra de "não aceitou contato" cancelar o envio', async () => {
    const modelo = await criarModelo(db, base, 'preso', 'desconhecido');
    // Antes dos envios: o trigger da 0005 cancela na hora o que já está na fila.
    await db.query(
      'insert into public.nao_aceitou_contato (conta_id, telefone_e164) values ($1, $2)',
      [base.contaId, TELEFONES_A[0]],
    );
    const a = await criarCampanha(db, base, modelo, 'A', TELEFONES_A);

    expect(await reivindicar(db)).toHaveLength(0);
    expect(await contarPorStatus(db, a, 'na_fila')).toBe(TELEFONES_A.length);
    expect(await contarPorStatus(db, a, 'cancelada')).toBe(0);

    // Aprovado de novo, a regra volta a valer: o número é cancelado e os outros saem.
    await mudarStatus(db, modelo, 'aprovado');

    expect(await reivindicar(db)).toHaveLength(TELEFONES_A.length - 1);
    expect(await contarPorStatus(db, a, 'cancelada')).toBe(1);
  });

  it('Modelo não aprovado não deixa a regra dos 90 dias cancelar o envio', async () => {
    const modeloOk = await criarModelo(db, base, 'ok', 'aprovado');
    const modeloPreso = await criarModelo(db, base, 'preso', 'desconhecido');
    const anterior = await criarCampanha(db, base, modeloOk, 'Anterior', []);
    const a = await criarCampanha(db, base, modeloPreso, 'A', TELEFONES_A);
    await db.query(
      `insert into public.envios
         (conta_id, campanha_id, telefone_e164, agendado_para, status, enviado_em, chave_idempotencia)
       values ($1, $2, $3, '2026-11-20T12:00:00Z', 'enviada', '2026-11-20T12:00:00Z',
         gen_random_uuid()::text)`,
      [base.contaId, anterior, TELEFONES_A[0]],
    );

    expect(await reivindicar(db)).toHaveLength(0);
    expect(await contarPorStatus(db, a, 'na_fila')).toBe(TELEFONES_A.length);
    expect(await contarPorStatus(db, a, 'cancelada')).toBe(0);

    await mudarStatus(db, modeloPreso, 'aprovado');

    expect(await reivindicar(db)).toHaveLength(TELEFONES_A.length - 1);
    expect(await contarPorStatus(db, a, 'cancelada')).toBe(1);
  });
});
