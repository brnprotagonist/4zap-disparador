import { expect, test } from '@playwright/test';

test('aba Campanhas mostra custo previsto e uso da Kapso antes de confirmar', async ({ page }) => {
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
  await expect(page).toHaveURL(/\/empresas$|\/listas$|\/campanhas$/);

  await page.goto('/campanhas');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Campanhas', exact: true }),
  ).toBeVisible();

  // O formulário pede lista, modelo, balões e quantidade (máx. 250) e o ritmo.
  await expect(page.getByLabel('Lista', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Modelo', { exact: true })).toBeVisible();
  await expect(page.getByLabel(/Quantidade de empresas/)).toBeVisible();
  await expect(page.getByLabel(/Ritmo — em quantos dias/)).toBeVisible();
  await expect(page.getByText(/2º balão — sem modelo aprovado próprio/)).toBeVisible();

  // Antes de confirmar: custo previsto e uso da Kapso no mês aparecem.
  await expect(page.getByRole('heading', { name: 'Custo previsto', exact: true })).toBeVisible();
  await expect(page.getByText(/Uso da Kapso no mês:/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criar campanha', exact: true })).toBeVisible();
});
