import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { criarBancoMigrado, MIGRAR_TIMEOUT } from './harness';

interface Chamada {
  url: string;
  headers: Record<string, string>;
}

async function disparar(db: PGlite): Promise<string[]> {
  const avisos: string[] = [];
  await db.query('select public.disparar_fila_painel()', [], {
    onNotice: (aviso) => {
      if (aviso.severity === 'WARNING') avisos.push(aviso.message ?? '');
    },
  });
  return avisos;
}

async function chamadas(db: PGlite): Promise<Chamada[]> {
  const { rows } = await db.query<Chamada>('select url, headers from net.chamadas');
  return rows;
}

describe('disparar_fila_painel: o pg_cron chama o painel com os segredos do Vault', () => {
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

  it('o cron agenda o disparo a cada minuto', async () => {
    const { rows } = await db.query('select nome, quando, comando from cron.agendados');
    expect(rows).toEqual([
      {
        nome: 'fila-envios-um-minuto',
        quando: '* * * * *',
        comando: 'select public.disparar_fila_painel();',
      },
    ]);
  });

  it('com os segredos no Vault, faz POST em <painel_url>/api/fila/processar com x-fila-segredo', async () => {
    await db.exec(`
      insert into vault.decrypted_secrets (name, decrypted_secret) values
        ('painel_url', 'https://painel.exemplo.test/'),
        ('fila_segredo', 'segredo-de-teste');
    `);

    expect(await disparar(db)).toEqual([]);
    const feitas = await chamadas(db);
    expect(feitas).toHaveLength(1);
    expect(feitas[0]?.url).toBe('https://painel.exemplo.test/api/fila/processar');
    expect(feitas[0]?.headers['x-fila-segredo']).toBe('segredo-de-teste');
  });

  it('sem os segredos, não chama o painel e avisa a causa', async () => {
    await db.exec(`
      insert into vault.decrypted_secrets (name, decrypted_secret)
      values ('painel_url', 'https://painel.exemplo.test');
    `);

    const avisos = await disparar(db);
    expect(await chamadas(db)).toEqual([]);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatch(/painel_url e fila_segredo.*Vault/);
  });
});
