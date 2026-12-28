import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// Config própria da skill verify-painel (não é a raiz). Não usa o servidor de
// outra pessoa: reuseExistingServer=false e porta dedicada (VERIFY_PAINEL_PORT).
function carregarEnvLocal(): void {
  const caminho = join(homedir(), '.4zap', '.env');
  if (!existsSync(caminho)) return;
  for (const linha of readFileSync(caminho, 'utf8').split(/\r?\n/)) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) continue;
    const indice = limpa.indexOf('=');
    if (indice <= 0) continue;
    const nome = limpa.slice(0, indice).trim();
    let valor = limpa.slice(indice + 1).trim();
    if (
      (valor.startsWith('"') && valor.endsWith('"')) ||
      (valor.startsWith("'") && valor.endsWith("'"))
    ) {
      valor = valor.slice(1, -1);
    }
    if (!process.env[nome]) process.env[nome] = valor;
  }
}

carregarEnvLocal();

const porta = Number(process.env.VERIFY_PAINEL_PORT ?? 3110);
const baseURL = `http://127.0.0.1:${porta}`;

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.verify.ts',
  reporter: 'list',
  workers: 1,
  retries: 0,
  timeout: 240_000,
  // O servidor de desenvolvimento compila cada rota na primeira visita.
  expect: { timeout: 30_000 },
  use: {
    baseURL,
    // Sem trace: a sessão de login não deve virar artefato.
    trace: 'off',
  },
  projects: [
    {
      name: 'desktop-1440x900',
      use: { viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile-390x844',
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    // O script dev do painel já leva --webpack: o Turbopack não resolve os imports .js dos pacotes.
    command: `pnpm --filter @4zap/painel dev --port ${porta}`,
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
    },
  },
});
