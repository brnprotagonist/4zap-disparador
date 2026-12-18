import { expect, test } from '@playwright/test';
import { FRASE_SAIDA } from '../apps/painel/lib/modelos/validacao.ts';
import { limparCriadosPeloE2E } from './limpeza.ts';

const nomeModelo = `modelo_e2e_${Date.now()}`;

test.afterAll(async () => {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_PASSWORD;
  if (!email || !senha) return;
  await limparCriadosPeloE2E(email, senha, [{ tabela: 'modelos', filtros: { nome: nomeModelo } }]);
});

test('sem login, visitar Modelos volta para a página de login', async ({ page }) => {
  await page.goto('/modelos');

  await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  await expect(page.getByRole('heading', { name: 'Entrar no 4zap' })).toBeVisible();
});

test('criar modelo com foto, legenda e 2º balão mostra a prévia e o status', async ({ page }) => {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_PASSWORD;
  test.skip(
    !email || !senha,
    'E2E_EMAIL e E2E_PASSWORD não definidos: defina o usuário único do cliente para rodar o cenário completo de Modelos.',
  );

  const legenda = `Conheça nossa linha de embalagens para a sua empresa. ${FRASE_SAIDA}`;

  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email ?? '');
  await page.getByLabel('Senha').fill(senha ?? '');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('navigation', { name: 'Abas do painel' })).toBeVisible();

  await page.getByRole('link', { name: 'Modelos', exact: true }).click();
  await expect(page).toHaveURL(/\/modelos$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Modelos', exact: true })).toBeVisible();

  await page.getByLabel('Nome do modelo').fill(nomeModelo);
  await page.getByLabel('URL da foto do cabeçalho').fill('https://exemplo.com/foto.jpg');
  await page.getByLabel(/Legenda do 1º balão/).fill(legenda);

  await page.getByLabel(/Adicionar 2º balão/).check();
  await page.getByLabel('Texto do 2º balão').fill('Segundo balão de teste.');
  await expect(page.getByText(/erro 131049/)).toBeVisible();

  // Prévia de como a mensagem chega no celular, antes de enviar.
  const previa = page.getByTestId('previa-celular');
  await expect(previa).toBeVisible();
  await expect(previa).toContainText(legenda);
  await expect(previa).toContainText('Segundo balão de teste.');

  await page.getByRole('button', { name: 'Enviar modelo para aprovação' }).click();

  await expect(page.getByRole('heading', { name: 'Modelo enviado para aprovação' })).toBeVisible();
  await expect(page.getByText(/Status:/)).toContainText('aprovado');
  await expect(page.getByText(/Categoria aprovada:/)).toContainText('marketing');
  await expect(page.getByText(/simulad/i).first()).toBeVisible();
  await expect(page.getByText(nomeModelo)).toBeVisible();
});
