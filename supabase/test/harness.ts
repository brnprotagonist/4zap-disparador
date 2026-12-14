import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

// Subir o PGlite e aplicar todas as migrations leva alguns segundos.
export const MIGRAR_TIMEOUT = 60_000;

const PASTA_MIGRATIONS = fileURLToPath(new URL('../migrations/', import.meta.url));

// O que o Supabase gerenciado já traz e o PGlite não tem: papéis da API,
// auth.uid() lendo o JWT, os default privileges de funções do schema
// public, e stubs de pg_cron, pg_net (com tabela de captura) e Vault.
const STUBS_SUPABASE = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid
  language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public
  grant execute on functions to anon, authenticated, service_role;

create schema cron;
create table cron.agendados (nome text primary key, quando text, comando text);
create function cron.schedule(p_nome text, p_quando text, p_comando text) returns bigint
  language sql
  as $$
    insert into cron.agendados values (p_nome, p_quando, p_comando)
    on conflict (nome) do update set quando = excluded.quando, comando = excluded.comando;
    select 1::bigint;
  $$;

create schema net;
create table net.chamadas (
  url text,
  body jsonb,
  params jsonb,
  headers jsonb,
  timeout_milliseconds integer
);
create function net.http_post(
  url text,
  body jsonb default '{}'::jsonb,
  params jsonb default '{}'::jsonb,
  headers jsonb default '{"Content-Type": "application/json"}'::jsonb,
  timeout_milliseconds integer default 5000
) returns bigint
  language sql
  as $$
    insert into net.chamadas values (url, body, params, headers, timeout_milliseconds);
    select 1::bigint;
  $$;

create schema vault;
create table vault.decrypted_secrets (name text primary key, decrypted_secret text);
`;

export function listarMigrations(): string[] {
  return readdirSync(PASTA_MIGRATIONS)
    .filter((nome) => nome.endsWith('.sql'))
    .sort();
}

// pg_cron e pg_net não existem no PGlite; os stubs acima fazem o papel
// deles. A troca vale só para o texto carregado aqui, nunca no arquivo.
function prepararSql(sql: string): string {
  return sql.replace(/^\s*create extension if not exists pg_(cron|net)\s*;/gim, '');
}

export async function criarBancoVazio(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(STUBS_SUPABASE);
  return db;
}

// Cada migration numa transação, como `supabase db push`.
export async function aplicarMigration(db: PGlite, nome: string): Promise<void> {
  const sql = prepararSql(readFileSync(join(PASTA_MIGRATIONS, nome), 'utf8'));
  try {
    await db.transaction(async (tx) => {
      await tx.exec(sql);
    });
  } catch (erro) {
    const falha = erro as { message: string; detail?: string; query?: string };
    // O PGlite anexa o SQL inteiro do arquivo ao erro; sem isso o relatório fica ilegível.
    delete falha.query;
    throw new Error(`${nome}: ${falha.message}${falha.detail ? ` (${falha.detail})` : ''}`, {
      cause: erro,
    });
  }
}

export async function criarBancoMigrado(): Promise<PGlite> {
  const db = await criarBancoVazio();
  for (const nome of listarMigrations()) await aplicarMigration(db, nome);
  return db;
}

// Roda `fn` com o papel e o usuário do JWT dentro de um savepoint: um erro
// (permissão, RLS) desfaz só o que `fn` fez. Chame dentro de uma transação.
export async function comoUsuario<T>(
  db: PGlite,
  papel: 'anon' | 'authenticated' | 'service_role',
  userId: string | null,
  fn: () => Promise<T>,
): Promise<T> {
  await db.exec('savepoint como_usuario');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId ?? '']);
  await db.exec(`set role ${papel}`);
  try {
    const resultado = await fn();
    await db.exec('release savepoint como_usuario');
    return resultado;
  } catch (erro) {
    await db.exec('rollback to savepoint como_usuario');
    throw erro;
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

// Sem trajetória de aquecimento a fila não libera nada (0009). Os testes que
// provam outras regras do claim partem de um Número já no Degrau de 250.
export async function registrarTrajetoriaNoDegrau250(db: PGlite, contaId: string): Promise<void> {
  await db.query(
    `insert into public.aquecimento_numero
       (conta_id, resposta_conexao, origem, inicio, degrau, degrau_desde, limite_diario)
     values ($1, 'usado', 'usado', '2026-11-01', 250, '2026-11-20', 250)`,
    [contaId],
  );
}
