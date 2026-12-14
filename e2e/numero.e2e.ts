import { expect, test } from '@playwright/test';

test('aba Número mostra qualidade, limite 24h, uso Kapso, checklist e relatório diário', async ({
  page,
}) => {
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
  await expect(page).toHaveURL(/\/empresas$|\/listas$|\/campanhas$|\/respostas$|\/numero$/);

  await page.goto('/numero');
  await expect(page.getByRole('heading', { name: 'Número' })).toBeVisible();

  // Qualidade do Número e dos Modelos (amarela pausa, vermelha para).
  await expect(page.getByRole('heading', { name: 'Qualidade do Número' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Qualidade dos Modelos' })).toBeVisible();

  // Limite da Meta de 250 empresas diferentes em 24 horas.
  await expect(page.getByRole('heading', { name: 'Limite da Meta em 24 horas' })).toBeVisible();
  await expect(page.getByText(/de 250|de\s*250/)).toBeVisible();

  // Uso da Kapso no mês, com aviso antes de passar de 2.000.
  await expect(page.getByRole('heading', { name: 'Uso da Kapso no mês' })).toBeVisible();

  // Checklist manual de perfil completo.
  await expect(page.getByRole('heading', { name: 'Perfil completo' })).toBeVisible();
  for (const rotulo of ['Logo', 'Descrição', 'Horário', 'Endereço', 'Site']) {
    await expect(page.getByLabel(new RegExp(rotulo))).toBeVisible();
  }

  // Relatório diário: entregues, lidas, respostas, saídas e qualidade.
  await expect(page.getByRole('heading', { name: 'Relatório diário' })).toBeVisible();
  for (const coluna of ['Entregues', 'Lidas', 'Respostas', 'Saídas', 'Qualidade']) {
    await expect(page.getByRole('columnheader', { name: coluna })).toBeVisible();
  }
});
