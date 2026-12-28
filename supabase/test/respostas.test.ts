import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  aplicarMigration,
  comoUsuario,
  criarBancoMigrado,
  criarBancoVazio,
  listarMigrations,
  MIGRAR_TIMEOUT,
} from './harness';

const USUARIO_DA_CONTA = '00000000-0000-4000-8000-00000000000a';
const INTRUSO = '00000000-0000-4000-8000-00000000000b';
const RECEBIDA_EM = '2026-12-14T15:30:00.000Z';

describe('migration 0015: respostas.lida_em', () => {
  it('preenche lida_em = recebida_em nas respostas existentes e deixa novas nulas', async () => {
    const db = await criarBancoVazio();
    try {
      for (const nome of listarMigrations()) {
        if (nome === '0015_respostas_lida.sql') break;
        await aplicarMigration(db, nome);
      }
      const conta = await db.query<{ id: string }>(
        `insert into public.contas (nome) values ('Cliente') returning id`,
      );
      const contaId = conta.rows[0]!.id;
      await db.query(
        `insert into public.respostas (conta_id, telefone_e164, razao_social, texto, recebida_em)
         values ($1, '+5511999999999', 'Empresa', 'respondi', $2)`,
        [contaId, RECEBIDA_EM],
      );

      await aplicarMigration(db, '0015_respostas_lida.sql');

      const existentes = await db.query<{ lida_em: string | null }>(
        'select lida_em from public.respostas',
      );
      expect(existentes.rows[0]?.lida_em).not.toBeNull();
      expect(new Date(existentes.rows[0]!.lida_em!).toISOString()).toBe(RECEBIDA_EM);

      const nova = await db.query<{ lida_em: string | null }>(
        `insert into public.respostas (conta_id, telefone_e164, razao_social, texto)
         values ($1, '+5511888888888', 'Empresa', 'outra') returning lida_em`,
        [contaId],
      );
      expect(nova.rows[0]?.lida_em).toBeNull();
    } finally {
      await db.close();
    }
  }, MIGRAR_TIMEOUT);

  it('cria o índice parcial das respostas não lidas por conta_id', async () => {
    const db = await criarBancoVazio();
    try {
      for (const nome of listarMigrations()) await aplicarMigration(db, nome);
      const { rows } = await db.query<{ indexdef: string }>(
        `select indexdef from pg_indexes
         where schemaname = 'public' and tablename = 'respostas'
           and indexname = 'respostas_nao_lidas_idx'`,
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]!.indexdef).toMatch(/\(conta_id, recebida_em DESC\)/i);
      expect(rows[0]!.indexdef).toMatch(/WHERE \(lida_em IS NULL\)/i);
    } finally {
      await db.close();
    }
  }, MIGRAR_TIMEOUT);
});

describe('respostas: usuário só lê, service_role marca como lida', () => {
  let db: PGlite;
  let propria: string;
  let vitima: string;

  beforeAll(async () => {
    db = await criarBancoMigrado();
  }, MIGRAR_TIMEOUT);

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.exec('begin');
    await db.query('insert into auth.users (id) values ($1), ($2)', [USUARIO_DA_CONTA, INTRUSO]);
    const { rows } = await db.query<{ propria: string; vitima: string }>(`
      with propria as (insert into public.contas (nome) values ('Própria') returning id),
      vitima as (insert into public.contas (nome) values ('Vítima') returning id)
      select (select id from propria) as propria, (select id from vitima) as vitima
    `);
    propria = rows[0]!.propria;
    vitima = rows[0]!.vitima;
    await db.query('insert into public.conta_usuarios (conta_id, user_id) values ($1, $2)', [
      propria,
      USUARIO_DA_CONTA,
    ]);
    await db.query(
      `insert into public.respostas (conta_id, telefone_e164, razao_social, texto)
       values ($1, '+5511999999999', 'Própria', 'minha'),
              ($2, '+5511888888888', 'Vítima', 'dela')`,
      [propria, vitima],
    );
  });

  afterEach(async () => {
    await db.exec('rollback');
  });

  it('usuário vinculado continua lendo só as respostas da própria Conta', async () => {
    const { rows } = await comoUsuario(db, 'authenticated', USUARIO_DA_CONTA, () =>
      db.query<{ texto: string }>('select texto from public.respostas'),
    );
    expect(rows).toEqual([{ texto: 'minha' }]);
  });

  it('usuário autenticado não consegue atualizar, inserir nem apagar respostas', async () => {
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_DA_CONTA, () =>
        db.query(`update public.respostas set lida_em = now()`),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_DA_CONTA, () =>
        db.query(
          `insert into public.respostas (conta_id, telefone_e164, razao_social, texto)
           values ($1, '+5511777777777', 'Empresa', 'nova')`,
          [propria],
        ),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_DA_CONTA, () =>
        db.query('delete from public.respostas'),
      ),
    ).rejects.toThrow(/permission denied/);

    const { rows } = await db.query<{ lida_em: string | null }>(
      'select lida_em from public.respostas order by razao_social',
    );
    expect(rows.every((linha) => linha.lida_em === null)).toBe(true);
  });

  it('service_role marca lida_em e enxerga as duas Contas', async () => {
    const { rows: alteradas } = await comoUsuario(db, 'service_role', null, () =>
      db.query(
        `update public.respostas set lida_em = $1 where conta_id = $2 returning conta_id`,
        [RECEBIDA_EM, vitima],
      ),
    );
    expect(alteradas).toHaveLength(1);
    const { rows } = await db.query<{ lida_em: string | null }>(
      'select lida_em from public.respostas where conta_id = $1',
      [vitima],
    );
    expect(new Date(rows[0]!.lida_em!).toISOString()).toBe(RECEBIDA_EM);
  });
});
