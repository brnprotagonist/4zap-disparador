import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Em desenvolvimento local os segredos ficam fora do repo, em ~/.4zap/.env.
// Carrega esse arquivo (quando presente) sem sobrescrever o ambiente, para o
// servidor do painel e os testes enxergarem as mesmas variáveis.
function carregarEnvLocal(): void {
  const caminho = join(homedir(), '.4zap', '.env');
  if (!existsSync(caminho)) {
    return;
  }
  for (const linha of readFileSync(caminho, 'utf8').split(/\r?\n/)) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) {
      continue;
    }
    const indice = limpa.indexOf('=');
    if (indice <= 0) {
      continue;
    }
    const nome = limpa.slice(0, indice).trim();
    let valor = limpa.slice(indice + 1).trim();
    if (
      (valor.startsWith('"') && valor.endsWith('"')) ||
      (valor.startsWith("'") && valor.endsWith("'"))
    ) {
      valor = valor.slice(1, -1);
    }
    if (!process.env[nome]) {
      process.env[nome] = valor;
    }
  }
}

carregarEnvLocal();

const porta = 3100;
// E2E_BASE_URL roda os cenários contra um painel publicado, sem servidor local.
const baseRemota = process.env.E2E_BASE_URL;
const baseURL = baseRemota ?? `http://127.0.0.1:${porta}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  reporter: 'list',
  // Os cenários usam o mesmo usuário, e Sair encerra todas as sessões dele.
  workers: 1,
  // Um painel publicado responde mais devagar que o servidor local.
  expect: { timeout: baseRemota ? 20_000 : 5_000 },
  use: {
    baseURL,
    // O trace gravaria o fill de E2E_PASSWORD num zip em test-results/.
    trace: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: baseRemota
    ? undefined
    : {
        command: `pnpm --filter @4zap/painel exec next dev --webpack --port ${porta}`,
        url: `${baseURL}/login`,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        env: {
          NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
          NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
          SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
        },
      },
});
