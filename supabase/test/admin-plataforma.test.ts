import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  comoUsuario,
  criarBancoMigrado,
  MIGRAR_TIMEOUT,
  registrarTrajetoriaNoDegrau250,
} from './harness';

// Segunda 14/12/2026 10h em Brasília (UTC-3), dentro da janela do claim.
const SEGUNDA = '2026-12-14T13:00:00Z';
const USUARIO_A = '00000000-0000-4000-8000-0000000000a1';
const USUARIO_B = '00000000-0000-4000-8000-0000000000b1';
const PERMISSAO = /permission denied|row-level security/;

interface Base {
  contaId: string;
  modeloId: string;
  listaId: string;
}

async function criarConta(db: PGlite, nome: string, usuario: string | null): Promise<Base> {
  const {
    rows: [base],
  } = await db.query<Base>(
    `
    with conta as (insert into public.contas (nome) values ($1) returning id),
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
    from conta, lista, modelo`,
    [nome],
  );
  if (!base) throw new Error('conta não criada');
  await registrarTrajetoriaNoDegrau250(db, base.contaId);
  if (usuario) {
    await db.query('insert into public.conta_usuarios (conta_id, user_id) values ($1, $2)', [
      base.contaId,
      usuario,
    ]);
  }
  return base;
}

async function criarEnvios(db: PGlite, base: Base, vencidos: number, prefixo: string) {
  const {
    rows: [campanha],
  } = await db.query<{ id: string }>(
    `insert into public.campanhas
       (conta_id, nome, lista_id, modelo_id, quantidade, dias, empresas_por_dia)
     values ($1, 'C', $2, $3, 250, 5, 250) returning id`,
    [base.contaId, base.listaId, base.modeloId],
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
}

async function reivindicar(db: PGlite): Promise<{ conta_id: string }[]> {
  const { rows } = await db.query<{ conta_id: string }>(
    'select * from public.claim_envios_vencidos(100, $1)',
    [SEGUNDA],
  );
  return rows;
}

async function contarNaFila(db: PGlite, contaId: string): Promise<number> {
  const { rows } = await db.query<{ total: number }>(
    `select count(*)::integer as total from public.envios
     where conta_id = $1 and status = 'na_fila'`,
    [contaId],
  );
  return rows[0]?.total ?? 0;
}

describe('admin da plataforma: bloqueio de Conta e recursos', () => {
  let db: PGlite;
  let a: Base;
  let b: Base;

  beforeAll(async () => {
    db = await criarBancoMigrado();
  }, MIGRAR_TIMEOUT);

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.exec('begin');
    await db.query('insert into auth.users (id) values ($1), ($2)', [USUARIO_A, USUARIO_B]);
    a = await criarConta(db, 'A', USUARIO_A);
    b = await criarConta(db, 'B', USUARIO_B);
    await db.query(`insert into public.conta_recursos (conta_id, recurso) values ($1, 'busca_cnpj'), ($2, 'busca_cnpj')`, [a.contaId, b.contaId]);
    await db.query('insert into public.admins_plataforma (user_id) values ($1)', [USUARIO_B]);
  });

  afterEach(async () => {
    await db.exec('rollback');
  });

  it('Conta nasce desbloqueada', async () => {
    const { rows } = await db.query<{ bloqueada: boolean; bloqueada_em: string | null }>(
      'select bloqueada, bloqueada_em from public.contas where id = $1',
      [a.contaId],
    );
    expect(rows[0]).toEqual({ bloqueada: false, bloqueada_em: null });
  });

  it('o usuário não muda bloqueada nem bloqueada_em da própria Conta', async () => {
    await db.query('update public.contas set bloqueada = true, bloqueada_em = now() where id = $1', [a.contaId]);
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_A, () =>
        db.query('update public.contas set bloqueada = false where id = $1', [a.contaId]),
      ),
    ).rejects.toThrow(PERMISSAO);
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_A, () =>
        db.query('update public.contas set bloqueada_em = null where id = $1', [a.contaId]),
      ),
    ).rejects.toThrow(PERMISSAO);
    const { rows } = await db.query<{ bloqueada: boolean }>(
      'select bloqueada from public.contas where id = $1',
      [a.contaId],
    );
    expect(rows[0]?.bloqueada).toBe(true);
  });

  it('o usuário ainda muda o nome da própria Conta', async () => {
    await comoUsuario(db, 'authenticated', USUARIO_A, () =>
      db.query(`update public.contas set nome = 'Novo nome' where id = $1`, [a.contaId]),
    );
    const { rows } = await db.query<{ nome: string }>(
      'select nome from public.contas where id = $1',
      [a.contaId],
    );
    expect(rows[0]?.nome).toBe('Novo nome');
  });

  it('o usuário não lê admins_plataforma, mesmo sendo admin', async () => {
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_B, () =>
        db.query('select * from public.admins_plataforma'),
      ),
    ).rejects.toThrow(PERMISSAO);
  });

  it('a service_role lê admins_plataforma', async () => {
    const { rows } = await comoUsuario(db, 'service_role', null, () =>
      db.query('select user_id from public.admins_plataforma'),
    );
    expect(rows).toEqual([{ user_id: USUARIO_B }]);
  });

  it('o usuário não insere nem apaga em conta_recursos', async () => {
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_A, () =>
        db.query(`insert into public.conta_recursos (conta_id, recurso) values ($1, 'busca_cnpj')`, [a.contaId]),
      ),
    ).rejects.toThrow(PERMISSAO);
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_A, () =>
        db.query('delete from public.conta_recursos where conta_id = $1', [a.contaId]),
      ),
    ).rejects.toThrow(PERMISSAO);
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_A, () =>
        db.query(`update public.conta_recursos set recurso = 'busca_cnpj' where conta_id = $1`, [a.contaId]),
      ),
    ).rejects.toThrow(PERMISSAO);
  });

  it('o usuário não se promove a admin da plataforma', async () => {
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_A, () =>
        db.query('insert into public.admins_plataforma (user_id) values ($1)', [USUARIO_A]),
      ),
    ).rejects.toThrow(PERMISSAO);
    const { rows } = await db.query('select 1 from public.admins_plataforma where user_id = $1', [
      USUARIO_A,
    ]);
    expect(rows).toHaveLength(0);
  });

  it('o usuário não muda bloqueada junto com o nome', async () => {
    await db.query('update public.contas set bloqueada = true, bloqueada_em = now() where id = $1', [a.contaId]);
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_A, () =>
        db.query(`update public.contas set nome = 'x', bloqueada = false where id = $1`, [a.contaId]),
      ),
    ).rejects.toThrow(PERMISSAO);
    const { rows } = await db.query<{ nome: string; bloqueada: boolean }>(
      'select nome, bloqueada from public.contas where id = $1',
      [a.contaId],
    );
    expect(rows[0]).toEqual({ nome: 'A', bloqueada: true });
  });

  it('o usuário lê só os conta_recursos da própria Conta', async () => {
    const { rows } = await comoUsuario(db, 'authenticated', USUARIO_A, () =>
      db.query<{ conta_id: string }>('select conta_id from public.conta_recursos'),
    );
    expect(rows).toEqual([{ conta_id: a.contaId }]);
  });

  it('o recurso só aceita valores conhecidos', async () => {
    await expect(
      db.query(`insert into public.conta_recursos (conta_id, recurso) values ($1, 'outro')`, [a.contaId]),
    ).rejects.toThrow(/check/);
  });

  it('anon não lê nenhuma das três tabelas', async () => {
    for (const tabela of ['admins_plataforma', 'conta_recursos', 'contas']) {
      await expect(
        comoUsuario(db, 'anon', null, () => db.query(`select * from public.${tabela}`)),
      ).rejects.toThrow(PERMISSAO);
    }
  });

  it('Conta bloqueada não sai: as linhas seguem na_fila, e a outra Conta sai', async () => {
    await criarEnvios(db, a, 3, '91');
    await criarEnvios(db, b, 2, '92');
    await db.query('update public.contas set bloqueada = true, bloqueada_em = now() where id = $1', [a.contaId]);

    const liberados = await reivindicar(db);

    expect(liberados).toHaveLength(2);
    expect(liberados.every((linha) => linha.conta_id === b.contaId)).toBe(true);
    expect(await contarNaFila(db, a.contaId)).toBe(3);
    const { rows } = await db.query<{ total: number }>(
      `select count(*)::integer as total from public.envios
       where conta_id = $1 and (status = 'cancelada' or ultimo_erro is not null)`,
      [a.contaId],
    );
    expect(rows[0]?.total).toBe(0);
  });

  it('depois do desbloqueio, a Conta volta a sair', async () => {
    await criarEnvios(db, a, 3, '91');
    await db.query('update public.contas set bloqueada = true, bloqueada_em = now() where id = $1', [a.contaId]);
    expect(await reivindicar(db)).toHaveLength(0);

    await db.query('update public.contas set bloqueada = false, bloqueada_em = null where id = $1', [a.contaId]);

    const liberados = await reivindicar(db);
    expect(liberados).toHaveLength(3);
    expect(liberados.every((linha) => linha.conta_id === a.contaId)).toBe(true);
  });
});
