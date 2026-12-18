import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { criarBancoMigrado, MIGRAR_TIMEOUT } from './harness';

describe('empresas.eh_mei', () => {
  let db: PGlite;
  let contaId: string;

  beforeAll(async () => {
    db = await criarBancoMigrado();
    const conta = await db.query<{ id: string }>(
      `insert into public.contas (nome) values ('Cliente') returning id`,
    );
    contaId = conta.rows[0]!.id;
  }, MIGRAR_TIMEOUT);

  afterAll(async () => {
    await db.close();
  });

  async function inserir(cnpj: string, ehMei?: boolean | null): Promise<boolean | null> {
    const resultado =
      ehMei === undefined
        ? await db.query<{ eh_mei: boolean | null }>(
            `insert into public.empresas (conta_id, cnpj, razao_social)
             values ($1, $2, 'Empresa') returning eh_mei`,
            [contaId, cnpj],
          )
        : await db.query<{ eh_mei: boolean | null }>(
            `insert into public.empresas (conta_id, cnpj, razao_social, eh_mei)
             values ($1, $2, 'Empresa', $3) returning eh_mei`,
            [contaId, cnpj, ehMei],
          );
    return resultado.rows[0]!.eh_mei;
  }

  it('aceita MEI não checado (null), como a busca grava empresa sem sinal', async () => {
    await expect(inserir('11222333000181', null)).resolves.toBeNull();
  });

  it('sem valor informado, a empresa fica com MEI não checado', async () => {
    await expect(inserir('37335118000180')).resolves.toBeNull();
  });

  it('guarda MEI e não MEI checados', async () => {
    await expect(inserir('99888777000155', true)).resolves.toBe(true);
    await expect(inserir('41222333000101', false)).resolves.toBe(false);
  });
});
