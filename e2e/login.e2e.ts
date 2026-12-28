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

  // A aba inicial é Hoje. As seis abas do painel novo ficam na ordem do desenho.
  const nav = page.getByRole('navigation', { name: 'Páginas' });
  await expect(nav).toBeVisible();
  await expect(page).toHaveURL(/\/hoje$/);
  const rotulos = ['Hoje', 'Disparos', 'Operações', 'Mensagens', 'Respostas', 'Número'];
  for (const rotulo of rotulos) {
    await expect(nav.getByRole('link', { name: rotulo, exact: true })).toBeVisible();
  }
  await expect(nav.getByRole('link', { name: 'Hoje', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await page.getByRole('button', { name: 'Perfil' }).click();
  await page.getByRole('menuitem', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
});
