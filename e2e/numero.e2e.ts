import { expect, test } from '@playwright/test';

test('aba Número mostra medidores, Degraus, Últimos dias, Perfil no WhatsApp, qualidade, limites, trajetória de aquecimento e o detalhe dos 14 dias', async ({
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
  await expect(page).toHaveURL(/\/hoje$/);

  await page.goto('/numero');
  await expect(page.getByRole('heading', { level: 1, name: 'Número', exact: true })).toBeVisible();

  for (const titulo of [
    'Últimos dias',
    'Perfil no WhatsApp',
    'Qualidade e limites',
    'Trajetória de aquecimento',
  ]) {
    await expect(page.getByRole('heading', { level: 2, name: titulo, exact: true })).toBeVisible();
  }

  await expect(page.locator('dl')).toHaveCount(0);
  await expect(page.locator('table:not([class])')).toHaveCount(0);

  await expect(page.getByRole('progressbar', { name: 'Hoje', exact: true })).toBeVisible();
  const ultimas24h = page.getByRole('progressbar', { name: 'Últimas 24 horas', exact: true });
  await expect(ultimas24h).toBeVisible();
  await expect(ultimas24h).toHaveAttribute('aria-valuetext', /^\d[\d.]* de 250$/);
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

  const qualidadeLimites = page.locator('section', {
    has: page.getByRole('heading', { level: 2, name: 'Qualidade e limites', exact: true }),
  });
  for (const rotulo of [
    'Qualidade',
    'Limite de hoje',
    'Últimas 24 horas',
    'Uso da Kapso no mês',
    'Dias seguidos de envio',
    'Campanhas pausadas ou paradas',
  ]) {
    await expect(qualidadeLimites.getByText(rotulo, { exact: true })).toBeVisible();
  }
  await expect(
    qualidadeLimites
      .locator('.linha', { hasText: 'Últimas 24 horas' })
      .getByText(/^\d[\d.]* de 250$/),
  ).toBeVisible();
  await expect(
    qualidadeLimites
      .locator('.linha', { hasText: 'Limite de hoje' })
      .getByText(/^(Nenhuma empresa hoje|\d+ empresas? por dia)$/),
  ).toBeVisible();
  await expect(
    qualidadeLimites.getByText(/Empresas diferentes nas últimas 24 horas/),
  ).toBeVisible();
  await expect(
    qualidadeLimites.getByText(/Qualidade amarela pausa as campanhas sozinha/),
  ).toBeVisible();

  const trajetoria = page.locator('section', {
    has: page.getByRole('heading', { level: 2, name: 'Trajetória de aquecimento', exact: true }),
  });
  await expect(trajetoria.getByText(/O 4zap não usa maturadores/)).toBeVisible();

  // Não começa a trajetória aqui: começar é irreversível no banco de demo.
  const pergunta = page.getByRole('group', { name: 'Pergunta da conexão', exact: true });
  const oQueFazer = page.getByLabel('O que fazer hoje', { exact: true });
  await expect(pergunta.or(oQueFazer)).toBeVisible();

  const etapas = trajetoria.getByRole('table', { name: 'Etapas da trajetória', exact: true });
  if ((await etapas.count()) > 0) {
    await expect(etapas).toHaveClass(/\btb\b/);
    await expect(etapas.locator('tbody tr[aria-current="step"]')).toHaveCount(1);
  }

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
