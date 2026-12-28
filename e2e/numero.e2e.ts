import { expect, test } from '@playwright/test';

test('aba Número mostra medidores, Degraus, Últimos dias, Perfil no WhatsApp, sinais, trajetória de aquecimento e o detalhe dos 14 dias', async ({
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
    'Últimos dias',
    'Perfil no WhatsApp',
    'Sinais do Número',
    'Trajetória de aquecimento',
    'Qualidade',
    'Limite de 24 horas',
    'Uso da Kapso',
  ]) {
    await expect(page.getByRole('heading', { level: 2, name: titulo, exact: true })).toBeVisible();
  }

  await expect(page.getByRole('progressbar', { name: 'Hoje', exact: true })).toBeVisible();
  const ultimas24h = page.getByRole('progressbar', { name: 'Últimas 24 horas', exact: true });
  await expect(ultimas24h).toBeVisible();
  await expect(ultimas24h).toHaveAttribute('aria-valuetext', /^\d[\d.]* de 250$/);
  await expect(
    page.getByText(/Empresas diferentes nas últimas 24 horas: \d+ de 250/),
  ).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Plano do mês', exact: true })).toBeVisible();

  const stepper = page.getByRole('list', { name: 'Limite por dia', exact: true });
  for (const faixa of ['30 por dia', '60 por dia', '120 por dia', '250 por dia']) {
    await expect(stepper.getByText(faixa, { exact: true })).toBeVisible();
  }

  await expect(page.getByRole('heading', { level: 2, name: 'Últimos dias' })).toBeVisible();
  const ultimosDias = page.locator('section', {
    has: page.getByRole('heading', { level: 2, name: 'Últimos dias', exact: true }),
  });
  await expect(ultimosDias.getByRole('rowheader', { name: 'Hoje', exact: true })).toBeVisible();

  const resumoMaisDias = page.getByText('Ver mais dias', { exact: true });
  await resumoMaisDias.click();
  await expect(resumoMaisDias).toBeVisible();
  const maisDias = page.locator('details', { has: resumoMaisDias });
  for (const coluna of ['Entregues', 'Lidas', 'Respostas', 'Saídas', 'Qualidade']) {
    await expect(maisDias.getByRole('columnheader', { name: coluna, exact: true })).toBeVisible();
  }

  const sinais = page.locator('section', {
    has: page.getByRole('heading', { level: 2, name: 'Sinais do Número', exact: true }),
  });
  for (const sinal of ['Limite diário', 'Dias seguidos de envio', 'Qualidade']) {
    await expect(sinais.getByText(sinal, { exact: true })).toBeVisible();
  }

  // Não começa a trajetória aqui: começar é irreversível no banco de demo.
  const pergunta = page.getByRole('group', { name: 'Pergunta da conexão', exact: true });
  const oQueFazer = page.getByLabel('O que fazer hoje', { exact: true });
  await expect(pergunta.or(oQueFazer)).toBeVisible();

  for (const item of ['Logo', 'Descrição', 'Horário', 'Endereço', 'Site']) {
    await expect(page.getByRole('checkbox', { name: item, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Salvar checklist', exact: true })).toHaveCount(0);

  const site = page.getByRole('checkbox', { name: 'Site', exact: true });
  const marcadoAntes = await site.isChecked();
  await site.setChecked(!marcadoAntes);
  await expect(page.getByRole('status')).toHaveText('Checklist salvo.');
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Site', exact: true })).toBeChecked({
    checked: !marcadoAntes,
  });

  await page.getByRole('checkbox', { name: 'Site', exact: true }).setChecked(marcadoAntes);
  await expect(page.getByRole('status')).toHaveText('Checklist salvo.');
});
