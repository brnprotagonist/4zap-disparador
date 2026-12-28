import { expect, test, type Page } from '@playwright/test';
import { FRASE_SAIDA } from '../apps/painel/lib/modelos/validacao.ts';
import { limparCriadosPeloE2E } from './limpeza.ts';

const nomeModelo = `modelo_e2e_${Date.now()}`;
const nomeModeloFoto = `modelo_e2e_foto_${Date.now()}`;
const URL_FOTO_OK = 'https://exemplo.com/foto.jpg';
const URL_FOTO_QUEBRADA = 'https://exemplo.com/nao-existe.jpg';
const IMAGEM_PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const AVISO_FOTO =
  'A foto não abriu. Confira o link: ele precisa ser público e terminar numa imagem.';

async function responderFoto(page: Page, url: string) {
  await page.route(url, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.from(IMAGEM_PNG_1X1, 'base64'),
    }),
  );
}

test.afterAll(async () => {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_PASSWORD;
  if (!email || !senha) return;
  await limparCriadosPeloE2E(email, senha, [
    { tabela: 'modelos', filtros: { nome: nomeModelo } },
    { tabela: 'modelos', filtros: { nome: nomeModeloFoto } },
  ]);
});

test('sem login, visitar Mensagens volta para a página de login', async ({ page }) => {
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
  await responderFoto(page, URL_FOTO_OK);

  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email ?? '');
  await page.getByLabel('Senha').fill(senha ?? '');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('navigation', { name: 'Páginas' })).toBeVisible();

  await page.getByRole('link', { name: 'Mensagens', exact: true }).click();
  await expect(page).toHaveURL(/\/modelos$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Mensagens', exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Nova mensagem' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(nomeModelo);
  await page.getByLabel('URL da foto do cabeçalho').fill(URL_FOTO_OK);
  await page.getByLabel('Texto', { exact: true }).fill(legenda);

  await page.locator('summary', { hasText: 'Foto e mais balões' }).click();
  await page.getByLabel('Adicionar 2º balão (opcional)').check();
  await page.getByLabel('Texto do 2º balão').fill('Segundo balão de teste.');
  await expect(page.getByText(/erro 131049/)).toBeVisible();

  // Prévia de como a mensagem chega no celular, antes de enviar.
  const previa = page.getByTestId('previa-celular');
  await expect(previa).toBeVisible();
  await expect(previa).toContainText(legenda);
  await expect(previa).toContainText('Segundo balão de teste.');

  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();

  await expect(
    page
      .getByRole('status')
      .filter({ hasText: /Mensagem criada em modo de teste\.|Enviada para aprovação da Meta\./ }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(nomeModelo) })).toBeVisible();
  await expect(page.getByText(/Status:/)).toContainText('Aprovada');
  await expect(page.getByText(/Categoria aprovada:/)).toContainText('Marketing');
  await expect(page.getByText(/simulad/i).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: nomeModelo })).toBeVisible();
});

test('foto que não abre mostra erro, não envia e corrigir a URL libera o envio', async ({
  page,
}) => {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_PASSWORD;
  test.skip(
    !email || !senha,
    'E2E_EMAIL e E2E_PASSWORD não definidos: defina o usuário único do cliente para rodar o cenário completo de Modelos.',
  );

  await page.route(URL_FOTO_QUEBRADA, (route) => route.abort());
  await responderFoto(page, URL_FOTO_OK);

  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email ?? '');
  await page.getByLabel('Senha').fill(senha ?? '');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('navigation', { name: 'Páginas' })).toBeVisible();

  await page.goto('/modelos');
  await page.getByRole('button', { name: 'Nova mensagem' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(nomeModeloFoto);
  await page.getByLabel('Texto', { exact: true }).fill(`Foto quebrada. ${FRASE_SAIDA}`);

  const envios: string[] = [];
  page.on('request', (pedido) => {
    if (pedido.method() === 'POST' && pedido.url().includes('/api/modelos'))
      envios.push(pedido.url());
  });

  await page.getByLabel('URL da foto do cabeçalho').fill(URL_FOTO_QUEBRADA);
  await expect(page.getByText(AVISO_FOTO)).toBeVisible();
  await expect(page.getByTestId('previa-celular').getByText('Foto não encontrada')).toBeVisible();
  const botaoEnviar = page.getByRole('button', { name: 'Enviar para aprovação' });
  await expect(botaoEnviar).toBeDisabled();
  await botaoEnviar.click({ force: true }).catch(() => undefined);
  expect(envios).toHaveLength(0);

  // Corrigir a URL tira o erro e libera o envio.
  await page.getByLabel('URL da foto do cabeçalho').fill(URL_FOTO_OK);
  await expect(page.getByText(AVISO_FOTO)).toHaveCount(0);
  await expect(botaoEnviar).toBeEnabled();
  await botaoEnviar.click();

  await expect(
    page
      .getByRole('status')
      .filter({ hasText: /Mensagem criada em modo de teste\.|Enviada para aprovação da Meta\./ }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: nomeModeloFoto })).toBeVisible();
});
