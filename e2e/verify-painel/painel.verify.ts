import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Locator } from '@playwright/test';
import { ABAS } from '../../apps/painel/lib/abas';

// Spec da skill verify-painel. O nome não casa **/*.e2e.ts, então o
// `pnpm test:e2e` normal (playwright.config.ts da raiz) a ignora; ela só roda
// pela config própria desta pasta, chamada por scripts/verify-painel.mjs,
// que cria o usuário fictício e semeia a Conta descartável (VERIFY_EMAIL/
// VERIFY_PASSWORD, só em memória).
function slug(rotulo: string): string {
  return rotulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
}

const TITULO_HOJE = /^(Bom dia|Boa tarde|Boa noite)/;

// O link de Respostas pode trazer um badge numérico no nome acessível.
function nomeDoLink(rotulo: string): RegExp {
  const escapado = rotulo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${escapado}(?:\\s+\\d+)?$`);
}

test('login, navega pelo painel novo (desktop e mobile), fotografa telas e pop-ups e sai', async ({
  page,
}, testInfo) => {
  const email = process.env.VERIFY_EMAIL;
  const senha = process.env.VERIFY_PASSWORD;
  const dirEvidencia = process.env.VERIFY_EVIDENCE_DIR;
  expect(email, 'VERIFY_EMAIL ausente: rode via scripts/verify-painel.mjs').toBeTruthy();
  expect(senha, 'VERIFY_PASSWORD ausente: rode via scripts/verify-painel.mjs').toBeTruthy();
  expect(
    dirEvidencia,
    'VERIFY_EVIDENCE_DIR ausente: rode via scripts/verify-painel.mjs',
  ).toBeTruthy();
  mkdirSync(dirEvidencia ?? '', { recursive: true });

  const errosConsole: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errosConsole.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (erro) => errosConsole.push(`pageerror: ${erro.message}`));

  const foto = async (nome: string) => {
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/^Carregando/)).toHaveCount(0);
    await page.screenshot({
      animations: 'disabled',
      path: join(dirEvidencia ?? '', `${nome}-${testInfo.project.name}.png`),
    });
  };

  // A 390px um item da barra pode sobrepor o vizinho: se o clique for
  // interceptado, foco + Enter é o caminho de teclado — nunca clique forçado
  // por coordenada.
  const clicar = async (alvo: Locator) => {
    try {
      await alvo.click({ timeout: 5_000 });
    } catch {
      await alvo.focus();
      await page.keyboard.press('Enter');
    }
  };

  const semRolagemHorizontal = async (tela: string) => {
    const medidas = await page.evaluate(() => {
      const elemento = document.scrollingElement ?? document.documentElement;
      return { scrollWidth: elemento.scrollWidth, innerWidth: window.innerWidth };
    });
    expect(
      medidas.scrollWidth,
      `rolagem horizontal em ${tela} (${testInfo.project.name}): ${medidas.scrollWidth} > ${medidas.innerWidth}`,
    ).toBeLessThanOrEqual(medidas.innerWidth);
  };

  const ehMobile = (page.viewportSize()?.width ?? 1440) <= 900;

  const abrirMais = async () => {
    await clicar(page.getByRole('button', { name: 'Mais', exact: true }));
    const painel = page.getByRole('dialog', { name: 'Mais', exact: true });
    await expect(painel).toBeVisible();
    return painel;
  };

  const fecharDialogo = async (dialogo: Locator) => {
    const fechar = dialogo.getByRole('button', { name: 'Fechar', exact: true });
    if ((await fechar.count()) > 0) {
      await clicar(fechar);
    } else {
      await page.keyboard.press('Escape');
    }
    await expect(dialogo).toBeHidden();
  };

  try {
    // Sem login: a rota protegida volta para /login; o print é esse estado.
    await page.goto('/hoje');
    await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'Entrar no 4zap', exact: true })).toBeVisible();
    await semRolagemHorizontal('login');
    await foto('00-login');

    await page.getByLabel('E-mail').fill(email ?? '');
    await page.getByLabel('Senha').fill(senha ?? '');
    await clicar(page.getByRole('button', { name: 'Entrar', exact: true }));

    await expect(page).toHaveURL(/\/hoje$/);
    await expect(page.getByRole('heading', { level: 1, name: TITULO_HOJE })).toBeVisible();

    if (ehMobile) {
      await expect(page.getByRole('navigation', { name: 'Navegação' })).toBeVisible();
    } else {
      const menu = page.getByRole('complementary', { name: 'Menu principal' });
      await expect(menu).toBeVisible();
      await expect(menu.getByRole('navigation', { name: 'Páginas' })).toBeVisible();
    }

    for (const aba of ABAS) {
      if (ehMobile) {
        const navMobile = page.getByRole('navigation', { name: 'Navegação' });
        await expect(navMobile).toBeVisible();
        const linkDireto = navMobile.getByRole('link', { name: nomeDoLink(aba.rotulo) });
        if ((await linkDireto.count()) > 0) {
          await clicar(linkDireto);
        } else {
          const painel = await abrirMais();
          await clicar(painel.getByRole('link', { name: nomeDoLink(aba.rotulo) }));
          await expect(painel).toBeHidden();
        }
      } else {
        const menu = page.getByRole('complementary', { name: 'Menu principal' });
        const navPaginas = menu.getByRole('navigation', { name: 'Páginas' });
        await expect(navPaginas).toBeVisible();
        await clicar(navPaginas.getByRole('link', { name: nomeDoLink(aba.rotulo) }));
      }

      await expect(page).toHaveURL(new RegExp(`${aba.href}$`));
      if (aba.href === '/hoje') {
        await expect(page.getByRole('heading', { level: 1, name: TITULO_HOJE })).toBeVisible();
      } else {
        await expect(
          page.getByRole('heading', { level: 1, name: aba.rotulo, exact: true }),
        ).toBeVisible();
      }
      await semRolagemHorizontal(aba.rotulo);
      await foto(slug(aba.rotulo));

      if (aba.href === '/hoje') {
        await page.goto('/hoje?pendencias=1');
        await expect(page).toHaveURL(/\/hoje\?pendencias=1$/);
        const dialogo = page.getByRole('dialog', { name: 'Esperando você', exact: true });
        await expect(dialogo).toBeVisible();
        await semRolagemHorizontal('hoje-pendencias');
        await foto('hoje-pendencias');

        // Campanha que o painel pausou sozinho: "Retomar" pede confirmação com o
        // motivo. A rota fica interceptada para o cenário nunca retomar de verdade.
        const acoes: string[] = [];
        await page.route('**/api/campanhas/*/acoes', async (rota) => {
          acoes.push(rota.request().url());
          await rota.abort();
        });
        await dialogo.getByRole('button', { name: 'Retomar', exact: true }).click();
        const confirmacao = page.getByRole('dialog', { name: 'Retomar mesmo assim?', exact: true });
        await expect(confirmacao).toBeVisible();
        await expect(confirmacao).toContainText('qualidade amarela');
        await foto('hoje-retomar-confirmacao');
        await confirmacao.getByRole('button', { name: 'Voltar', exact: true }).click();
        await expect(confirmacao).toBeHidden();
        expect(acoes).toEqual([]);
        await page.unroute('**/api/campanhas/*/acoes');
        await fecharDialogo(dialogo);
      }

      if (aba.href === '/campanhas') {
        await page.goto('/campanhas?novo=1');
        await expect(page).toHaveURL(/\/campanhas\?novo=1$/);
        const dialogo = page.getByRole('dialog', { name: 'Novo disparo', exact: true });
        await expect(dialogo).toBeVisible();
        await semRolagemHorizontal('disparos-novo');
        const rodape = dialogo.locator('.modal-foot');
        await expect(rodape).toContainText(/empresas?/);
        const custo = rodape.getByLabel(/^Custo previsto: R\$/);
        await expect(custo).toBeVisible();
        await expect(custo).toBeInViewport();
        if (ehMobile) {
          const caixa = await rodape.boundingBox();
          const altura = page.viewportSize()?.height ?? 844;
          expect(caixa?.height ?? 0).toBeLessThanOrEqual(altura * 0.3);
        }
        await foto('disparos-novo');
        await fecharDialogo(dialogo);
      }

      if (aba.href === '/listas') {
        await clicar(page.getByRole('button', { name: 'Nova operação', exact: true }));
        const dialogo = page.getByRole('dialog', { name: 'Nova operação', exact: true });
        await expect(dialogo).toBeVisible();
        await semRolagemHorizontal('operacoes-nova');
        await foto('operacoes-nova');
        await fecharDialogo(dialogo);
      }

      if (aba.href === '/modelos') {
        await clicar(page.getByRole('button', { name: 'Nova mensagem', exact: true }));
        await expect(page.getByLabel('Nome', { exact: true })).toBeVisible();
        await semRolagemHorizontal('mensagens-nova');
        await foto('mensagens-nova');
      }
    }

    if (ehMobile) {
      const painel = await abrirMais();
      await clicar(painel.getByRole('button', { name: 'Sair', exact: true }));
    } else {
      await clicar(page.getByRole('button', { name: 'Perfil', exact: true }));
      const menuPerfil = page.getByRole('menu', { name: 'Perfil', exact: true });
      await expect(menuPerfil).toBeVisible();
      await clicar(menuPerfil.getByRole('menuitem', { name: 'Sair', exact: true }));
    }
    await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'Entrar no 4zap', exact: true })).toBeVisible();
  } finally {
    writeFileSync(
      join(dirEvidencia ?? '', `console-erros-${testInfo.project.name}.txt`),
      errosConsole.length ? `${errosConsole.join('\n')}\n` : 'nenhum erro de console\n',
    );
  }
});
