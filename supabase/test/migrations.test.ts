import { describe, expect, it } from 'vitest';
import { aplicarMigration, criarBancoVazio, listarMigrations, MIGRAR_TIMEOUT } from './harness';

describe('migrations do Supabase', () => {
  it('aplicam todas, em ordem, sem erro', async () => {
    const db = await criarBancoVazio();
    const aplicadas: string[] = [];
    for (const nome of listarMigrations()) {
      await aplicarMigration(db, nome);
      aplicadas.push(nome);
    }
    expect(aplicadas.length).toBeGreaterThanOrEqual(7);
    await db.close();
  }, MIGRAR_TIMEOUT);
});
