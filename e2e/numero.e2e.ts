import { expect, test } from '@playwright/test';

test('aba Número mostra qualidade, limite de 24 horas, uso da Kapso, perfil e relatório', async ({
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
  await expect(page).toHaveURL(/\/empresas$|\/listas$|\/campanhas$|\/respostas$/);

  await page.goto('/numero');
  await expect(page.getByRole('heading', { level: 1, name: 'Número', exact: true })).toBeVisible();

  for (const titulo of [
    'Qualidade',
    'Limite de 24 horas',
    'Uso da Kapso',
    'Perfil completo',
    'Relatório diário',
  ]) {
    await expect(page.getByRole('heading', { level: 2, name: titulo, exact: true })).toBeVisible();
  }
  await expect(
    page.getByText(/Empresas diferentes nas últimas 24 horas: \d+ de 250/),
  ).toBeVisible();

  for (const item of ['Logo', 'Descrição', 'Horário', 'Endereço', 'Site']) {
    await expect(page.getByRole('checkbox', { name: item, exact: true })).toBeVisible();
  }

  const site = page.getByRole('checkbox', { name: 'Site', exact: true });
  const marcadoAntes = await site.isChecked();
  await site.setChecked(!marcadoAntes);
  await page.getByRole('button', { name: 'Salvar checklist', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Checklist salvo.');
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Site', exact: true })).toBeChecked({
    checked: !marcadoAntes,
  });

  await page.getByRole('checkbox', { name: 'Site', exact: true }).setChecked(marcadoAntes);
  await page.getByRole('button', { name: 'Salvar checklist', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Checklist salvo.');
});
