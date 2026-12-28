import { expect, test } from '@playwright/test';
import { limparCriadosPeloE2E } from './limpeza.ts';

const carimbo = Date.now();
const nomeLista = `E2E Listas ${carimbo}`;
const razaoSocialAceita = `Empresa E2E Uma ${carimbo}`;
const sufixoTelefone = String(carimbo).slice(-8).padStart(8, '0');
const celularBloqueado = `(11) 9${sufixoTelefone.slice(0, 4)}-${sufixoTelefone.slice(4)}`;
const e164Bloqueado = `+55119${sufixoTelefone}`;
const mascaraBloqueado = `(11) 9••••-${sufixoTelefone.slice(4)}`;
const motivoBloqueado = `E2E respondeu sair ${carimbo}`;

test.afterAll(async () => {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_PASSWORD;
  if (!email || !senha) return;
  await limparCriadosPeloE2E(email, senha, [
    { tabela: 'listas', filtros: { nome: nomeLista } },
    { tabela: 'empresas', filtros: { cnpj: '11222333000181', razao_social: razaoSocialAceita } },
    { tabela: 'nao_aceitou_contato', filtros: { telefone_e164: e164Bloqueado } },
  ]);
});

test('aba Operações importa CSV com prévia/recusadas, mostra prontas e adiciona bloqueado', async ({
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

  await page.goto('/listas');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Operações', exact: true }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Importar planilha', exact: true }).first().click();
  const dialogoImportar = page.getByRole('dialog', { name: 'Importar planilha', exact: true });
  await expect(dialogoImportar).toBeVisible();

  const csv = [
    'cnpj,razao_social,celular',
    `11222333000181,${razaoSocialAceita},(11) 98765-4321`,
    '37335118000180,Empresa E2E Fixo,1130000000',
    '99888777000155,Empresa E2E Invalida,123',
  ].join('\n');
  await dialogoImportar.locator('#importar-arquivo-csv').setInputFiles({
    name: 'listas-teste.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  });

  // Prévia: a linha aceita aparece com o celular mascarado.
  await expect(
    dialogoImportar.getByRole('heading', { name: 'Prévia da planilha', exact: true }),
  ).toBeVisible();
  await expect(
    dialogoImportar.getByRole('cell', { name: '(11) 9••••-4321', exact: true }),
  ).toBeVisible();
  await expect(dialogoImportar.getByText('+5511987654321', { exact: true })).toHaveCount(0);

  // Relatório de recusadas com os motivos.
  await expect(
    dialogoImportar.getByRole('heading', { name: 'Linhas recusadas', exact: true }),
  ).toBeVisible();
  await expect(
    dialogoImportar.getByRole('cell', { name: 'telefone fixo (só celular)', exact: true }),
  ).toBeVisible();
  await expect(
    dialogoImportar.getByRole('cell', { name: 'telefone inválido', exact: true }),
  ).toBeVisible();

  await dialogoImportar.getByLabel('Nome da lista', { exact: true }).fill(nomeLista);
  await dialogoImportar.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('importada com 1 empresa', {
    timeout: 30_000,
  });

  const linhaLista = page.getByRole('listitem').filter({ hasText: nomeLista });
  await expect(linhaLista).toBeVisible();
  await expect(linhaLista.getByText('1 empresa', { exact: true })).toBeVisible();

  // Detalhe das prontas: regras da lista limpa e celular mascarado.
  await linhaLista
    .getByRole('button', { name: `1 pronta em ${nomeLista}, ver quem ficou de fora` })
    .click();
  const dialogoDetalhe = page.getByRole('dialog', { name: '1 de 1 pronta', exact: true });
  await expect(dialogoDetalhe).toBeVisible();
  await expect(
    dialogoDetalhe.getByRole('heading', { name: 'Removidas por regra', exact: true }),
  ).toBeVisible();
  for (const regra of [
    'sem celular',
    'empresa inativa',
    'MEI',
    'telefone em vários CNPJs',
    'recebeu nos últimos 90 dias',
    'não aceitou contato',
  ]) {
    await expect(dialogoDetalhe.getByText(regra, { exact: true })).toBeVisible();
  }
  await expect(dialogoDetalhe.getByText('(11) 9••••-4321', { exact: true })).toBeVisible();
  await expect(dialogoDetalhe.getByLabel('Nome da lista limpa', { exact: true })).toBeVisible();
  await expect(
    dialogoDetalhe.getByRole('button', { name: 'Salvar só as prontas', exact: true }),
  ).toBeVisible();
  await dialogoDetalhe.getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(dialogoDetalhe).toBeHidden();

  // Bloqueados: lista mascarada e inclusão de um celular com motivo.
  await page.getByRole('button', { name: /bloqueados$/ }).click();
  const dialogoBloqueados = page.getByRole('dialog', { name: 'Bloqueados', exact: true });
  await expect(dialogoBloqueados).toBeVisible();
  await expect(
    dialogoBloqueados.getByRole('heading', { name: 'Quem não quer receber', exact: true }),
  ).toBeVisible();
  await expect(dialogoBloqueados.getByText(/nunca mais recebe mensagem/)).toBeVisible();
  await dialogoBloqueados.getByLabel('Celular', { exact: true }).fill(celularBloqueado);
  await dialogoBloqueados.getByLabel('Motivo', { exact: true }).fill(motivoBloqueado);
  await dialogoBloqueados.getByRole('button', { name: 'Bloquear celular', exact: true }).click();
  await expect(dialogoBloqueados.getByRole('status')).toContainText(
    'Celular bloqueado. Nenhuma mensagem foi enviada para a pessoa.',
    { timeout: 30_000 },
  );
  await expect(dialogoBloqueados.getByText(mascaraBloqueado, { exact: true })).toBeVisible();
  await expect(dialogoBloqueados.getByText(motivoBloqueado, { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(e164Bloqueado);
});
