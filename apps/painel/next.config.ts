import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// Em desenvolvimento local os segredos ficam fora do repo, em ~/.4zap/.env
// (ver AGENTS.md). Carrega esse arquivo quando presente, sem sobrescrever
// variáveis já definidas no ambiente, e expõe as NEXT_PUBLIC_* ao navegador.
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

const nextConfig: NextConfig = {
  // O pacote @4zap/whatsapp é distribuído como TypeScript cru (src/index.ts):
  // o Next precisa transpilar esse workspace para resolver os imports internos.
  transpilePackages: ['@4zap/whatsapp', '@4zap/empresas'],
  turbopack: {
    root: join(dirname(fileURLToPath(import.meta.url)), '..', '..'),
  },
  webpack: (config) => {
    // @4zap/whatsapp (TypeScript cru) importa os próprios módulos com
    // extensão .js estilo NodeNext; no pacote eles são .ts de verdade.
    config.resolve.extensionAlias = {
      '.js': ['.ts', '.tsx', '.js'],
      '.mjs': ['.mts', '.mjs'],
    };
    return config;
  },
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
  },
};

export default nextConfig;
