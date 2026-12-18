import { expect, test } from '@playwright/test';

test('aba Empresas abre com frase, filtros, busca e uso do CNPJá', async ({ page }) => {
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
  const nav = page.getByRole('navigation', { name: 'Abas do painel' });
  await expect(nav).toBeVisible();
  test.skip(
    (await nav.getByRole('link', { name: 'Empresas', exact: true }).count()) === 0,
    "A Conta do E2E_EMAIL não tem o recurso busca_cnpj: conceda com insert into public.conta_recursos (conta_id, recurso) values ('<conta>', 'busca_cnpj') (README, seção Admin da plataforma).",
  );
  await page.goto('/empresas');
  await expect(page).toHaveURL(/\/empresas$/);

  await expect(
    page.getByRole('heading', { level: 1, name: 'Empresas', exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Descreva o público numa frase')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Converter frase em filtros' })).toBeVisible();
  await expect(page.getByLabel(/Atividades \(CNAE/)).toBeVisible();
  await expect(page.getByLabel(/Cidades \(uma por linha/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Buscar empresas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Uso do CNPJá', exact: true })).toBeVisible();
  await expect(page.getByText(/consultas em cache/)).toBeVisible();

  // Editar os filtros antes de buscar é parte do fluxo: os campos aceitam texto.
  await page
    .getByLabel(/Atividades \(CNAE/)
    .fill('1091102 - Fabricação de produtos de panificação');
  await page.getByLabel(/Cidades \(uma por linha/).fill('São Paulo;SP');
  await expect(page.getByLabel(/Atividades \(CNAE/)).toHaveValue(/1091102/);
});
