import { expect, test } from '@playwright/test';

test('aba Listas importa CSV com prévia/recusadas e mostra contagens da lista limpa', async ({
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
  await expect(page).toHaveURL(/\/empresas$|\/listas$/);

  await page.goto('/listas');
  await expect(page.getByRole('heading', { name: 'Listas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Não aceitou contato' })).toBeVisible();

  const nomeLista = `E2E Listas ${Date.now()}`;
  const csv = [
    'cnpj,razao_social,celular',
    '11222333000181,Empresa E2E Uma,(11) 98765-4321',
    '37335118000180,Empresa E2E Fixo,1130000000',
    '99888777000155,Empresa E2E Invalida,123',
  ].join('\n');
  await page.locator('#planilha-csv').setInputFiles({
    name: 'listas-teste.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  });

  // Prévia: a linha aceita aparece já com o celular em E.164.
  await expect(page.getByRole('heading', { name: 'Prévia da planilha' })).toBeVisible();
  await expect(page.getByText('+5511987654321')).toBeVisible();
  // Relatório de recusadas com os motivos.
  await expect(page.getByRole('heading', { name: 'Linhas recusadas' })).toBeVisible();
  await expect(page.getByText('telefone fixo (só celular)')).toBeVisible();
  await expect(page.getByText('telefone inválido')).toBeVisible();

  await page.getByLabel('Nome da lista').fill(nomeLista);
  await page.getByRole('button', { name: 'Importar planilha' }).click();
  await expect(page.getByRole('status')).toContainText('importada com 1 empresa(s)', {
    timeout: 30_000,
  });

  // Lista limpa: contagens por regra da lista recém-importada.
  await page.getByRole('button', { name: `Ver lista limpa de ${nomeLista}` }).click();
  await expect(page.getByRole('heading', { name: 'Lista limpa' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Removidas por regra' })).toBeVisible();
  await expect(page.getByText('sem celular')).toBeVisible();
  await expect(page.getByText('empresa inativa')).toBeVisible();
  await expect(page.getByText('MEI')).toBeVisible();
  await expect(page.getByText('telefone em vários CNPJs')).toBeVisible();
  await expect(page.getByText('recebeu nos últimos 90 dias')).toBeVisible();
  await expect(page.getByText('não aceitou contato').first()).toBeVisible();
});
