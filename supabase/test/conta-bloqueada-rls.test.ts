import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { comoUsuario, criarBancoMigrado, MIGRAR_TIMEOUT } from './harness';

const USUARIO_A = '00000000-0000-4000-8000-0000000000a1';
const USUARIO_B = '00000000-0000-4000-8000-0000000000b1';
const ADMIN = '00000000-0000-4000-8000-0000000000c1';
const RLS = /row-level security/;
const PERMISSAO = /permission denied|row-level security/;

interface Base {
  contaId: string;
  listaId: string;
  modeloId: string;
  campanhaId: string;
}

async function criarConta(db: PGlite, nome: string, usuario: string, prefixo: string) {
  const {
    rows: [base],
  } = await db.query<Base>(
    `
    with conta as (insert into public.contas (nome) values ($1) returning id),
    vinculo as (
      insert into public.conta_usuarios (conta_id, user_id) select id, $2 from conta
    ),
    lista as (
      insert into public.listas (conta_id, nome) select id, 'Lista' from conta returning id
    ),
    modelo as (
      insert into public.modelos (conta_id, nome, categoria, status, imagem_url, legenda)
      select id, 'oferta', 'marketing', 'aprovado', 'https://exemplo.test/a.png',
        'Olá! Se não for do seu interesse, é só me avisar.'
      from conta returning id
    ),
    campanha as (
      insert into public.campanhas
        (conta_id, nome, lista_id, modelo_id, quantidade, dias, empresas_por_dia)
      select conta.id, 'C', lista.id, modelo.id, 10, 1, 10 from conta, lista, modelo
      returning id
    )
    select conta.id as "contaId", lista.id as "listaId", modelo.id as "modeloId", campanha.id as "campanhaId"
    from conta, lista, modelo, campanha`,
    [nome, usuario],
  );
  if (!base) throw new Error('conta não criada');
  await db.query(
    `insert into public.empresas (conta_id, cnpj, razao_social) values ($1, $2, 'Empresa')`,
    [base.contaId, prefixo.padEnd(14, '0')],
  );
  await db.query(
    `insert into public.envios
       (conta_id, campanha_id, telefone_e164, agendado_para, chave_idempotencia)
     values ($1, $2, '+5511' || $3 || '0000001', now(), gen_random_uuid()::text)`,
    [base.contaId, base.campanhaId, prefixo.slice(0, 2)],
  );
  return base;
}

async function contar(db: PGlite, usuario: string, tabela: string): Promise<number> {
  const { rows } = await comoUsuario(db, 'authenticated', usuario, () =>
    db.query<{ total: number }>(`select count(*)::integer as total from public.${tabela}`),
  );
  return rows[0]?.total ?? 0;
}

describe('Conta bloqueada também no RLS (restritiva por conta_id)', () => {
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
    await db.query('insert into auth.users (id) values ($1), ($2), ($3)', [
      USUARIO_A,
      USUARIO_B,
      ADMIN,
    ]);
    a = await criarConta(db, 'A', USUARIO_A, '11');
    b = await criarConta(db, 'B', USUARIO_B, '22');
  });

  afterEach(async () => {
    await db.exec('rollback');
  });

  async function bloquearA() {
    await db.query('update public.contas set bloqueada = true, bloqueada_em = now() where id = $1', [
      a.contaId,
    ]);
  }

  async function tabelasComContaId(): Promise<string[]> {
    const { rows } = await db.query<{ table_name: string }>(
      `select c.table_name
       from information_schema.columns c
       join information_schema.tables t
         on t.table_schema = c.table_schema and t.table_name = c.table_name
        and t.table_type = 'BASE TABLE'
       where c.table_schema = 'public' and c.column_name = 'conta_id'
       order by c.table_name`,
    );
    return rows.map((linha) => linha.table_name);
  }

  it('toda tabela com conta_id (menos conta_usuarios) tem a policy restritiva', async () => {
    const tabelas = (await tabelasComContaId()).filter((t) => t !== 'conta_usuarios');
    expect(tabelas).toEqual(
      expect.arrayContaining(['empresas', 'campanhas', 'envios', 'conta_recursos']),
    );
    const { rows } = await db.query<{ tablename: string; policyname: string }>(
      `select tablename, policyname from pg_policies
       where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd = 'ALL'
         and roles = '{authenticated}'`,
    );
    const policies = new Set(rows.map((linha) => `${linha.tablename}:${linha.policyname}`));
    for (const tabela of tabelas) {
      expect(policies.has(`${tabela}:${tabela}_conta_nao_bloqueada`), tabela).toBe(true);
    }
  });

  it('o usuário da Conta bloqueada não lê nenhuma tabela com conta_id, exceto conta_usuarios', async () => {
    await bloquearA();
    for (const tabela of await tabelasComContaId()) {
      const proprias = await comoUsuario(db, 'authenticated', USUARIO_A, () =>
        db
          .query<{ total: number }>(
            `select count(*)::integer as total from public.${tabela} where conta_id = $1`,
            [a.contaId],
          )
          .catch((erro: Error) => {
            // Tabela sem grant de leitura para authenticated: também é negado.
            if (PERMISSAO.test(erro.message)) return { rows: [{ total: 0 }] };
            throw erro;
          }),
      );
      if (tabela === 'conta_usuarios') expect(proprias.rows[0]?.total, tabela).toBe(1);
      else expect(proprias.rows[0]?.total, tabela).toBe(0);
    }
  });

  it('a Conta bloqueada não lê empresas, campanhas nem envios, e não insere', async () => {
    await bloquearA();
    for (const tabela of ['empresas', 'campanhas', 'envios']) {
      expect(await contar(db, USUARIO_A, tabela), tabela).toBe(0);
    }
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_A, () =>
        db.query(
          `insert into public.empresas (conta_id, cnpj, razao_social) values ($1, '99999999999999', 'X')`,
          [a.contaId],
        ),
      ),
    ).rejects.toThrow(RLS);
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_A, () =>
        db.query(
          `insert into public.campanhas
             (conta_id, nome, lista_id, modelo_id, quantidade, dias, empresas_por_dia)
           values ($1, 'N', $2, $3, 10, 1, 10)`,
          [a.contaId, a.listaId, a.modeloId],
        ),
      ),
    ).rejects.toThrow(RLS);
    await expect(
      comoUsuario(db, 'authenticated', USUARIO_A, () =>
        db.query(
          `insert into public.envios
             (conta_id, campanha_id, telefone_e164, agendado_para, chave_idempotencia)
           values ($1, $2, '+5511900000000', now(), 'x')`,
          [a.contaId, a.campanhaId],
        ),
      ),
    ).rejects.toThrow(RLS);
  });

  it('a Conta bloqueada também não altera nem apaga as próprias linhas', async () => {
    await bloquearA();
    const alterou = await comoUsuario(db, 'authenticated', USUARIO_A, () =>
      db.query(`update public.empresas set razao_social = 'Hack' where conta_id = $1`, [a.contaId]),
    );
    expect(alterou.affectedRows).toBe(0);
    const apagou = await comoUsuario(db, 'authenticated', USUARIO_A, () =>
      db.query('delete from public.envios where conta_id = $1', [a.contaId]),
    );
    expect(apagou.affectedRows).toBe(0);
    const { rows } = await db.query<{ total: number }>(
      `select count(*)::integer as total from public.envios where conta_id = $1`,
      [a.contaId],
    );
    expect(rows[0]?.total).toBe(1);
  });

  it('a Conta bloqueada ainda lê contas e conta_usuarios, para o aviso do layout', async () => {
    await bloquearA();
    const { rows } = await comoUsuario(db, 'authenticated', USUARIO_A, () =>
      db.query<{ bloqueada: boolean }>('select bloqueada from public.contas'),
    );
    expect(rows).toEqual([{ bloqueada: true }]);
    expect(await contar(db, USUARIO_A, 'conta_usuarios')).toBe(1);
  });

  it('a outra Conta, não bloqueada, segue lendo e escrevendo', async () => {
    await bloquearA();
    for (const tabela of ['empresas', 'campanhas', 'envios']) {
      expect(await contar(db, USUARIO_B, tabela), tabela).toBe(1);
    }
    await comoUsuario(db, 'authenticated', USUARIO_B, () =>
      db.query(
        `insert into public.empresas (conta_id, cnpj, razao_social) values ($1, '88888888888888', 'Y')`,
        [b.contaId],
      ),
    );
    expect(await contar(db, USUARIO_B, 'empresas')).toBe(2);
  });

  it('ao desbloquear, o acesso volta', async () => {
    await bloquearA();
    expect(await contar(db, USUARIO_A, 'empresas')).toBe(0);
    await db.query('update public.contas set bloqueada = false, bloqueada_em = null where id = $1', [
      a.contaId,
    ]);
    for (const tabela of ['empresas', 'campanhas', 'envios']) {
      expect(await contar(db, USUARIO_A, tabela), tabela).toBe(1);
    }
    await comoUsuario(db, 'authenticated', USUARIO_A, () =>
      db.query(
        `insert into public.empresas (conta_id, cnpj, razao_social) values ($1, '99999999999999', 'X')`,
        [a.contaId],
      ),
    );
  });

  it('a service_role continua lendo a Conta bloqueada', async () => {
    await bloquearA();
    const { rows } = await comoUsuario(db, 'service_role', null, () =>
      db.query<{ total: number }>(
        `select count(*)::integer as total from public.envios where conta_id = $1`,
        [a.contaId],
      ),
    );
    expect(rows[0]?.total).toBe(1);
  });
});

describe('sou_admin_plataforma()', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await criarBancoMigrado();
  }, MIGRAR_TIMEOUT);

  afterAll(async () => {
    await db.close();
  });

  beforeEach(async () => {
    await db.exec('begin');
    await db.query('insert into auth.users (id) values ($1), ($2)', [ADMIN, USUARIO_A]);
    await db.query('insert into public.admins_plataforma (user_id) values ($1)', [ADMIN]);
  });

  afterEach(async () => {
    await db.exec('rollback');
  });

  it('dá true para o admin e false para outro usuário', async () => {
    const consulta = (usuario: string) =>
      comoUsuario(db, 'authenticated', usuario, () =>
        db.query<{ sou: boolean }>('select public.sou_admin_plataforma() as sou'),
      );
    expect((await consulta(ADMIN)).rows[0]?.sou).toBe(true);
    expect((await consulta(USUARIO_A)).rows[0]?.sou).toBe(false);
  });

  it('anon não executa', async () => {
    await expect(
      comoUsuario(db, 'anon', null, () => db.query('select public.sou_admin_plataforma()')),
    ).rejects.toThrow(/permission denied/);
  });
});
