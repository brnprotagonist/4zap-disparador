import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoMigrado, MIGRAR_TIMEOUT } from './harness';

const USUARIO_DA_CONTA = '00000000-0000-4000-8000-00000000000a';
const INTRUSO = '00000000-0000-4000-8000-00000000000b';

interface Contas {
  propria: string;
  vitima: string;
}

async function vinculos(db: PGlite): Promise<{ conta_id: string; user_id: string }[]> {
  const { rows } = await db.query<{ conta_id: string; user_id: string }>(
    'select conta_id, user_id from public.conta_usuarios order by user_id',
  );
  return rows;
}

describe('conta_usuarios: o vínculo usuário–Conta é só leitura para o usuário', () => {
  let db: PGlite;
  let contas: Contas;

  beforeAll(async () => {
    db = await criarBancoMigrado();
  }, MIGRAR_TIMEOUT);

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.exec('begin');
    await db.query('insert into auth.users (id) values ($1), ($2)', [USUARIO_DA_CONTA, INTRUSO]);
    const { rows } = await db.query<Contas>(`
      with propria as (insert into public.contas (nome) values ('Própria') returning id),
      vitima as (insert into public.contas (nome) values ('Vítima') returning id)
      select (select id from propria) as propria, (select id from vitima) as vitima
    `);
    contas = rows[0]!;
    await db.query('insert into public.conta_usuarios (conta_id, user_id) values ($1, $2)', [
      contas.propria,
      USUARIO_DA_CONTA,
    ]);
  });

  afterEach(async () => {
    await db.exec('rollback');
  });

  it('usuário sem vínculo não se vincula a uma Conta', async () => {
    await expect(
      comoUsuario(db, 'authenticated', INTRUSO, () =>
        db.query('insert into public.conta_usuarios (conta_id, user_id) values ($1, $2)', [
          contas.vitima,
          INTRUSO,
        ]),
      ),
    ).rejects.toThrow(/permission denied|row-level security/);
  });

  it('usuário vinculado não troca a Conta do vínculo nem o apaga', async () => {
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_DA_CONTA, () =>
        db.query('update public.conta_usuarios set conta_id = $1', [contas.vitima]),
      ),
    ).rejects.toThrow(/permission denied|row-level security/);
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_DA_CONTA, () =>
        db.query('delete from public.conta_usuarios'),
      ),
    ).rejects.toThrow(/permission denied|row-level security/);

    expect(await vinculos(db)).toEqual([{ conta_id: contas.propria, user_id: USUARIO_DA_CONTA }]);
  });

  it('usuário vinculado continua vendo só o próprio vínculo', async () => {
    const { rows } = await comoUsuario(db, 'authenticated', USUARIO_DA_CONTA, () =>
      db.query('select conta_id from public.conta_usuarios'),
    );
    expect(rows).toEqual([{ conta_id: contas.propria }]);
  });
});
