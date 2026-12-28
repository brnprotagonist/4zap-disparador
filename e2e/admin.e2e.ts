import { expect, test } from '@playwright/test';

// O usuário único do cliente (E2E_EMAIL) não é admin da plataforma: /admin tem
// que responder 404, igual a uma página que não existe, e nenhuma aba aponta para lá.
test('/admin responde 404 para quem não é admin da plataforma e não aparece nas abas', async ({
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

  await expect(page.getByRole('link', { name: /admin/i })).toHaveCount(0);

  await page.getByRole('button', { name: 'Perfil', exact: true }).click();
  const menuPerfil = page.getByRole('menu', { name: 'Perfil', exact: true });
  await expect(menuPerfil).toBeVisible();
  await expect(menuPerfil.getByRole('menuitem', { name: /admin/i })).toHaveCount(0);
  await page.keyboard.press('Escape');

  const resposta = await page.goto('/admin');
  expect(resposta?.status()).toBe(404);

  // Qualquer método em /admin e /api/admin responde como uma rota que não existe.
  const inexistente = await page.request.get('/api/rota-que-nao-existe');
  const corpoInexistente = await inexistente.text();
  const bloqueio = '/api/admin/contas/00000000-0000-4000-8000-000000000000/bloqueio';
  for (const metodo of ['get', 'post', 'put', 'delete'] as const) {
    const api = await page.request[metodo](bloqueio);
    expect(api.status(), metodo).toBe(inexistente.status());
    expect(await api.text(), metodo).toBe(corpoInexistente);
  }

  const naoEncontrada = await page.goto('/endereco-que-nao-existe');
  expect(naoEncontrada?.status()).toBe(404);
  await expect(
    page.getByRole('heading', { name: 'Página não encontrada', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir para Hoje', exact: true })).toBeVisible();
});
