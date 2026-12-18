import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { ABAS } from '../../apps/painel/lib/abas';

// Spec da skill verify-painel. O nome não casa **/*.e2e.ts, então o
// `pnpm test:e2e` normal (playwright.config.ts da raiz) a ignora; ela só roda
// pela config própria desta pasta, chamada por scripts/verify-painel.mjs,
// que cria o usuário fictício (VERIFY_EMAIL/VERIFY_PASSWORD, só em memória).
function slug(rotulo: string): string {
  return rotulo
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
}

test('login, visita as abas visíveis pelos links e faz logout', async ({ page }, testInfo) => {
  const email = process.env.VERIFY_EMAIL;
  const senha = process.env.VERIFY_PASSWORD;
  const dirEvidencia = process.env.VERIFY_EVIDENCE_DIR;
  expect(email, 'VERIFY_EMAIL ausente: rode via scripts/verify-painel.mjs').toBeTruthy();
  expect(senha, 'VERIFY_PASSWORD ausente: rode via scripts/verify-painel.mjs').toBeTruthy();
  expect(
    dirEvidencia,
    'VERIFY_EVIDENCE_DIR ausente: rode via scripts/verify-painel.mjs',
  ).toBeTruthy();
  mkdirSync(dirEvidencia ?? '', { recursive: true });

  const errosConsole: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errosConsole.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (erro) => errosConsole.push(`pageerror: ${erro.message}`));

  const foto = async (nome: string) => {
    await page.screenshot({
      path: join(dirEvidencia ?? '', `${nome}-${testInfo.project.name}.png`),
    });
  };

  // Sem login: a aba volta para /login (proxy.ts); o print é esse estado.
  await page.goto('/empresas');
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  await expect(page.getByRole('heading', { name: 'Entrar no 4zap' })).toBeVisible();
  await foto('00-login');

  await page.getByLabel('E-mail').fill(email ?? '');
  await page.getByLabel('Senha').fill(senha ?? '');
  await page.getByRole('button', { name: 'Entrar' }).click();

  // Empresas só existe com o recurso busca_cnpj: as abas visíveis são as do nav,
  // e a aba inicial é a primeira delas.
  const nav = page.getByRole('navigation', { name: 'Abas do painel' });
  await expect(nav).toBeVisible();
  const abasVisiveis = [];
  for (const aba of ABAS) {
    if ((await nav.getByRole('link', { name: aba.rotulo, exact: true }).count()) > 0) {
      abasVisiveis.push(aba);
    }
  }
  const inicial = abasVisiveis[0];
  expect(inicial, 'nenhuma aba visível no nav depois do login').toBeDefined();
  if (!abasVisiveis.some((aba) => aba.href === '/empresas')) {
    const aviso = 'Conta sem busca_cnpj: aba Empresas fora do nav (esperado).';
    testInfo.annotations.push({ type: 'aviso', description: aviso });
    console.log(aviso);
  }
  await expect(page).toHaveURL(new RegExp(`${inicial?.href ?? ''}$`));
  await expect(
    page.getByRole('heading', { level: 1, name: inicial?.rotulo ?? '', exact: true }),
  ).toBeVisible();

  // A 390px um item da barra pode sobrepor o vizinho (ver gotcha em
  // features/abas-do-painel.md): se o clique for interceptado, foco + Enter
  // é o caminho de teclado — nunca clique forçado por coordenada.
  const clicar = async (alvo: ReturnType<typeof page.getByRole>) => {
    try {
      await alvo.click({ timeout: 5_000 });
    } catch {
      await alvo.focus();
      await page.keyboard.press('Enter');
    }
  };

  for (const aba of abasVisiveis) {
    const link = page.getByRole('link', { name: aba.rotulo, exact: true });
    await clicar(link);
    await expect(page).toHaveURL(new RegExp(`${aba.href}$`));
    await expect(
      page.getByRole('heading', { level: 1, name: aba.rotulo, exact: true }),
    ).toBeVisible();
    await foto(slug(aba.rotulo));
  }

  await clicar(page.getByRole('button', { name: 'Sair' }));
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  await expect(page.getByRole('heading', { name: 'Entrar no 4zap' })).toBeVisible();

  writeFileSync(
    join(dirEvidencia ?? '', `console-erros-${testInfo.project.name}.txt`),
    errosConsole.length ? `${errosConsole.join('\n')}\n` : 'nenhum erro de console\n',
  );
});
