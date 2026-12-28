import { expect, test } from '@playwright/test';

test('tela Disparos mostra custo previsto, uso da Kapso e aviso do 2º balão antes de disparar', async ({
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
  await expect(page).toHaveURL(/\/empresas$|\/listas$|\/campanhas$/);

  await page.goto('/campanhas');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Disparos', exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Novo disparo' }).click();
  const popup = page.getByRole('dialog', { name: 'Novo disparo' });
  await expect(popup).toBeVisible();

  // O formulário pede lista (Para), mensagem, modo, início e ritmo.
  await expect(popup.getByLabel('Para')).toBeVisible();
  await expect(popup.getByLabel('Mensagem', { exact: true })).toBeVisible();
  await expect(popup.getByLabel('Mensagens por dia')).toBeVisible();
  await expect(popup.getByLabel('Por quantos dias')).toBeVisible();
  await expect(popup.getByText(/Até \d+ por dia no seu número/)).toBeVisible();
  await expect(
    popup.getByText('Só o 1º balão pode sair: os outros ainda não têm modelo aprovado próprio.'),
  ).toBeVisible();

  // Antes de confirmar: custo previsto e uso da Kapso no mês aparecem.
  await expect(
    popup.getByText(/R\$ 0,\d+ por balão, \d+ (empresa|empresas), \d+ (balão|balões)/),
  ).toBeVisible();
  await expect(popup.getByText(/Uso da Kapso no mês:/)).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Disparar', exact: true })).toBeVisible();
});
