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
  await expect(page).toHaveURL(/\/empresas$|\/listas$|\/campanhas$|\/respostas$/);

  await expect(page.getByRole('link', { name: /admin/i })).toHaveCount(0);

  const resposta = await page.goto('/admin');
  expect(resposta?.status()).toBe(404);

  const api = await page.request.post(
    '/api/admin/contas/00000000-0000-4000-8000-000000000000/bloqueio',
    {
      data: { bloquear: true },
    },
  );
  expect(api.status()).toBe(404);
});
