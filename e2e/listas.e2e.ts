import { expect, test } from '@playwright/test';
import { limparCriadosPeloE2E } from './limpeza.ts';

const carimbo = Date.now();
const nomeLista = `E2E Listas ${carimbo}`;
const razaoSocialAceita = `Empresa E2E Uma ${carimbo}`;

test.afterAll(async () => {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_PASSWORD;
  if (!email || !senha) return;
  await limparCriadosPeloE2E(email, senha, [
    { tabela: 'listas', filtros: { nome: nomeLista } },
    { tabela: 'empresas', filtros: { cnpj: '11222333000181', razao_social: razaoSocialAceita } },
  ]);
});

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
  await expect(page.getByRole('heading', { level: 1, name: 'Listas', exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Não aceitou contato', exact: true }),
  ).toBeVisible();

  const csv = [
    'cnpj,razao_social,celular',
    `11222333000181,${razaoSocialAceita},(11) 98765-4321`,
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
  await expect(page.getByRole('cell', { name: '+5511987654321', exact: true })).toBeVisible();
  // Relatório de recusadas com os motivos.
  await expect(page.getByRole('heading', { name: 'Linhas recusadas' })).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'telefone fixo (só celular)', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('cell', { name: 'telefone inválido', exact: true })).toBeVisible();

  await page.getByLabel('Nome da lista', { exact: true }).fill(nomeLista);
  await page.getByRole('button', { name: 'Importar planilha' }).click();
  await expect(page.getByRole('status')).toContainText('importada com 1 empresa(s)', {
    timeout: 30_000,
  });

  // Lista limpa: contagens por regra da lista recém-importada.
  await page.getByRole('button', { name: `Ver lista limpa de ${nomeLista}`, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Lista limpa', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Removidas por regra' })).toBeVisible();
  const listaLimpa = page.getByRole('region', { name: 'Lista limpa', exact: true });
  for (const regra of [
    'sem celular',
    'empresa inativa',
    'MEI',
    'telefone em vários CNPJs',
    'recebeu nos últimos 90 dias',
    'não aceitou contato',
  ]) {
    await expect(listaLimpa.getByRole('cell', { name: regra, exact: true })).toBeVisible();
  }
});
