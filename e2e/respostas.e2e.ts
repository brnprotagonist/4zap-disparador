import { expect, test } from '@playwright/test';

test('aba Respostas é só de leitura e avisa que a resposta é pelo app', async ({ page }) => {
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

  await page.goto('/respostas');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Respostas', exact: true }),
  ).toBeVisible();

  // Só leitura: a resposta é pelo celular e não há campo de texto livre no painel.
  await expect(page.getByText('Responda pelo WhatsApp do celular.', { exact: true })).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /enviar|responder/i })).toHaveCount(0);

  // A busca fica na lista e a caixa de entrada (vazia ou com conversas) aparece.
  await expect(page.getByRole('searchbox', { name: 'Buscar resposta' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Lista de respostas' })).toBeVisible();
});
