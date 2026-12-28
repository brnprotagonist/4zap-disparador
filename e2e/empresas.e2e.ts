import { expect, test } from '@playwright/test';

const USO_CNPJA = {
  requisicoes: 2,
  consultasCacheEstimadas: 1,
  limiteRequisicoesPorSegundo: 1,
  cotaCacheMensalPlanoFree: 100,
  cotaTempoRealMensalPlanoFree: 10,
  saldoOficial: 'Saldo oficial de teste.',
};

const EMPRESA_BUSCA = {
  cnpj: '11222333000181',
  razaoSocial: 'Padaria Exemplo E2E',
  atividadeCodigo: '1091102',
  atividadeDescricao: 'Fabricação de produtos de panificação',
  cidade: 'Campinas',
  uf: 'SP',
  situacaoCodigo: '2',
  situacao: 'ativa',
  celular: '+5519987654321',
  ehMei: false,
};

const EMPRESA_BUSCA_2 = {
  ...EMPRESA_BUSCA,
  cnpj: '22333444000192',
  razaoSocial: 'Padaria Segunda Página E2E',
  celular: '+5519987654322',
};

test('modal Buscar empresas converte a frase, confere filtros e busca empresas', async ({
  page,
}) => {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_PASSWORD;
  test.skip(
    !email || !senha,
    'E2E_EMAIL e E2E_PASSWORD não definidos: defina o usuário único do cliente para rodar o fluxo completo.',
  );

  await page.route('**/api/empresas/uso', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ uso: USO_CNPJA }),
    });
  });
  await page.route('**/api/empresas/frase', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        filtros: {
          cnaes: [{ codigo: '1091102', descricao: 'Fabricação de produtos de panificação' }],
          cidades: [{ nome: 'Campinas', uf: 'SP' }],
          situacoes: ['ativa'],
        },
        custoEstimadoUsd: 0.000123,
      }),
    });
  });
  await page.route('**/api/empresas/buscar', async (route) => {
    const corpo = route.request().postDataJSON() as { cursor?: string };
    if (corpo.cursor === undefined) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          empresas: [EMPRESA_BUSCA],
          total: 2,
          nextCursor: 'cursor-e2e-pagina-2',
          consultasCacheEstimadas: 1,
          uso: USO_CNPJA,
        }),
      });
      return;
    }
    if (corpo.cursor !== 'cursor-e2e-pagina-2') {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ erro: 'Cursor inesperado no E2E.' }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        empresas: [EMPRESA_BUSCA, EMPRESA_BUSCA_2],
        total: 2,
        consultasCacheEstimadas: 2,
        uso: USO_CNPJA,
      }),
    });
  });

  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email ?? '');
  await page.getByLabel('Senha').fill(senha ?? '');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/);

  const respostaEmpresas = await page.request.get('/empresas', { maxRedirects: 0 });
  test.skip(
    respostaEmpresas.status() === 404,
    "A Conta do E2E_EMAIL não tem o recurso busca_cnpj: conceda com insert into public.conta_recursos (conta_id, recurso) values ('<conta>', 'busca_cnpj') (README, seção Admin da plataforma).",
  );

  await page.goto('/listas?buscar=1');
  const modal = page.getByRole('dialog', { name: 'Buscar empresas' });
  await expect(modal).toBeVisible();
  await expect(
    modal.getByText('Buscas nesta sessão: 2. O plano grátis traz até 1.000 empresas por mês.'),
  ).toBeVisible();
  await expect(modal).not.toContainText('requisição(ões)');
  await expect(modal).not.toContainText('US$');

  await modal.getByLabel('Ramo e cidade').fill('Padarias em Campinas');
  await modal.getByRole('button', { name: 'Converter frase em filtros' }).click();
  await expect(modal.getByText('MEI fica fora da busca')).toBeVisible();

  await expect(modal.getByRole('heading', { name: 'Confira antes de buscar' })).toBeVisible();
  const atividades = modal.getByLabel(/Atividades \(CNAE/);
  const cidades = modal.getByLabel(/Cidades \(uma por linha/);
  await expect(atividades).toHaveValue(/1091102/);
  await expect(cidades).toHaveValue(/Campinas;SP/);
  await expect(modal).not.toContainText('US$');

  // Conferir e editar atividades e cidades antes de buscar faz parte do fluxo.
  await atividades.fill('1091102 - Fabricação de produtos de panificação');
  await cidades.fill('Campinas;SP');
  await expect(atividades).toHaveValue(/1091102/);

  await modal.getByRole('button', { name: 'Buscar empresas' }).click();
  await expect(modal.getByRole('heading', { name: 'Resultados (1 de 2)' })).toBeVisible();
  await expect(modal.getByText('Padaria Exemplo E2E', { exact: true })).toBeVisible();
  await expect(modal.getByText(/Campinas\/SP/)).toBeVisible();
  await expect(modal.getByLabel('Nome da lista')).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Salvar na operação' })).toBeVisible();

  const carregarMais = modal.getByRole('button', { name: 'Carregar mais 50' });
  await expect(carregarMais).toBeVisible();
  await expect(
    modal.getByText('Cada empresa carregada conta no plano grátis de 1.000 por mês.'),
  ).toBeVisible();

  await carregarMais.click();
  await expect(modal.getByRole('heading', { name: 'Resultados (2 de 2)' })).toBeVisible();
  await expect(modal.getByText('Padaria Segunda Página E2E', { exact: true })).toBeVisible();
  await expect(modal.getByText('Padaria Exemplo E2E', { exact: true })).toBeVisible();
  await expect(carregarMais).toHaveCount(0);
});
