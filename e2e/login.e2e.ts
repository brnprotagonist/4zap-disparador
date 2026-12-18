import { expect, test } from '@playwright/test';

test('sem login, visitar uma aba volta para a página de login', async ({ page }) => {
  await page.goto('/empresas');

  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  await expect(page.getByRole('heading', { name: 'Entrar no 4zap' })).toBeVisible();
  await expect(page.getByLabel('E-mail')).toBeVisible();
  await expect(page.getByLabel('Senha')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
});

test('login com o usuário do cliente abre o painel e sair volta ao login', async ({ page }) => {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_PASSWORD;
  test.skip(
    !email || !senha,
    'E2E_EMAIL e E2E_PASSWORD não definidos: defina o usuário único do cliente para rodar o login completo.',
  );

  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email ?? '');
  await page.getByLabel('Senha').fill(senha ?? '');
  await page.getByRole('button', { name: 'Entrar' }).click();

  // A aba inicial é a primeira visível: Empresas só existe com o recurso busca_cnpj.
  const nav = page.getByRole('navigation', { name: 'Abas do painel' });
  await expect(nav).toBeVisible();
  const temEmpresas = (await nav.getByRole('link', { name: 'Empresas', exact: true }).count()) > 0;
  await expect(page).toHaveURL(temEmpresas ? /\/empresas$/ : /\/listas$/);
  const esperadas = ['Listas', 'Modelos', 'Campanhas', 'Respostas', 'Número'];
  for (const rotulo of temEmpresas ? ['Empresas', ...esperadas] : esperadas) {
    await expect(nav.getByRole('link', { name: rotulo, exact: true })).toBeVisible();
  }

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
});
