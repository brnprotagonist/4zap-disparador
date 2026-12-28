import { expect, test } from '@playwright/test';
import { FRASE_SAIDA } from '../apps/painel/lib/modelos/validacao.ts';
import { limparCriadosPeloE2E } from './limpeza.ts';

const carimbo = Date.now();
const nomeLista = `E2E Disparos ${carimbo}`;
const razaoSocial = `Empresa E2E Disparo ${carimbo}`;
const nomeModelo = `disparo_e2e_${carimbo}`;
const sufixoTelefone = String(carimbo).slice(-8);

test.afterAll(async () => {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_PASSWORD;
  if (!email || !senha) return;
  await limparCriadosPeloE2E(email, senha, [
    { tabela: 'listas', filtros: { nome: nomeLista } },
    { tabela: 'empresas', filtros: { cnpj: '37335118000180', razao_social: razaoSocial } },
    { tabela: 'modelos', filtros: { nome: nomeModelo } },
  ]);
});

test('tela Disparos mostra custo previsto, uso da Kapso e aviso do 2º balão antes de disparar', async ({
  page,
}) => {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_PASSWORD;
  test.skip(
    !email || !senha,
    'E2E_EMAIL e E2E_PASSWORD não definidos: defina o usuário único do cliente para rodar o fluxo completo.',
  );

  await page.route('https://exemplo.com/foto.jpg', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        'base64',
      ),
    }),
  );

  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email ?? '');
  await page.getByLabel('Senha').fill(senha ?? '');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/);

  // A Conta do e2e começa vazia: o cenário cria a própria Lista e o próprio Modelo.
  await page.goto('/listas');
  await page.getByRole('button', { name: 'Importar planilha', exact: true }).first().click();
  const importar = page.getByRole('dialog', { name: 'Importar planilha', exact: true });
  await importar.locator('#importar-arquivo-csv').setInputFiles({
    name: 'disparo-teste.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      `cnpj,razao_social,celular
37335118000180,${razaoSocial},119${sufixoTelefone}`,
    ),
  });
  await importar.getByLabel('Nome da lista', { exact: true }).fill(nomeLista);
  await importar.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('importada com 1 empresa', {
    timeout: 30_000,
  });

  await page.goto('/modelos');
  await page.getByRole('button', { name: 'Nova mensagem' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(nomeModelo);
  await page.getByLabel('URL da foto do cabeçalho').fill('https://exemplo.com/foto.jpg');
  await page
    .getByLabel('Texto', { exact: true })
    .fill(`Embalagens para a sua empresa. ${FRASE_SAIDA}`);
  await page.locator('summary', { hasText: 'Foto e mais balões' }).click();
  await page.getByLabel('Adicionar 2º balão (opcional)').check();
  await page.getByLabel('Texto do 2º balão').fill('Segundo balão de teste.');
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: /Mensagem criada em modo de teste\.|Enviada para aprovação da Meta\./ }),
  ).toBeVisible();

  // Número que ainda não pode enviar: o painel bloqueia antes de confirmar.
  let limitePorDia = 0;
  await page.route('**/api/campanhas', async (route) => {
    const resposta = await route.fetch();
    await route.fulfill({ response: resposta, json: { ...(await resposta.json()), limitePorDia } });
  });
  await page.goto('/campanhas');
  await page.getByRole('button', { name: 'Novo disparo' }).click();
  const bloqueado = page.getByRole('dialog', { name: 'Novo disparo' });
  await expect(bloqueado.getByText(/Seu número ainda não pode enviar/).first()).toBeVisible();
  await expect(bloqueado.getByRole('button', { name: 'Disparar', exact: true })).toBeDisabled();

  limitePorDia = 120;
  await page.goto('/campanhas');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Disparos', exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Novo disparo' }).click();
  const popup = page.getByRole('dialog', { name: 'Novo disparo' });
  await expect(popup).toBeVisible();

  // O formulário pede lista (Para), mensagem, modo, início e ritmo.
  await popup.getByLabel('Para').selectOption({ label: `${nomeLista} (1 pronta)` });
  await popup
    .getByLabel('Mensagem', { exact: true })
    .selectOption({ label: `${nomeModelo} — Marketing` });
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
  // Para aqui: uma Campanha criada entraria na fila de envio.
  await expect(popup.getByRole('button', { name: 'Disparar', exact: true })).toBeEnabled();
});
