import { expect, test } from '@playwright/test';

test('aba Hoje mostra saudação, métricas e troca o período pela URL', async ({ page }) => {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_PASSWORD;
  test.skip(
    !email || !senha,
    'E2E_EMAIL e E2E_PASSWORD não definidos: defina o usuário único do cliente para rodar o fluxo completo.',
  );

  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email ?? '');
  await page.getByLabel('Senha').fill(senha ?? '');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/);

  await expect(
    page.getByRole('heading', { level: 1, name: /^(Bom dia|Boa tarde|Boa noite)\./ }),
  ).toBeVisible();

  const metricas = page.locator('.metrics');
  for (const rotulo of ['Enviadas', 'Entregues', 'Lidas', 'Respostas', 'Gasto estimado']) {
    await expect(metricas.getByText(rotulo, { exact: true })).toBeVisible();
  }

  await page.getByRole('link', { name: '7 dias', exact: true }).click();
  await expect(page).toHaveURL(/\/hoje\?periodo=7$/);
  await page.getByRole('link', { name: '30 dias', exact: true }).click();
  await expect(page).toHaveURL(/\/hoje\?periodo=30$/);
});
