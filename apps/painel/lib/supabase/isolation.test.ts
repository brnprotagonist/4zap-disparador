import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function lerModulo(arquivo: string): string {
  return readFileSync(new URL(arquivo, import.meta.url), 'utf8');
}

// Garante que a chave de serviço (service_role) nunca entra no caminho do
// navegador: só o módulo server-only pode citar SUPABASE_SERVICE_ROLE_KEY.
describe('isolamento da chave service_role', () => {
  it('o cliente do navegador usa só a chave anon e não importa o módulo administrativo', () => {
    const cliente = lerModulo('./client.ts');
    expect(cliente).toContain('NEXT_PUBLIC_SUPABASE_ANON_KEY');
    expect(cliente).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    // Nenhum import pode apontar para o módulo administrativo.
    expect(cliente).not.toMatch(/from\s+['"][^'"]*server-admin['"]/);
    expect(cliente).not.toMatch(/import\s+['"][^'"]*server-admin['"]/);
  });

  it('o módulo administrativo é server-only e usa a SUPABASE_SERVICE_ROLE_KEY', () => {
    const admin = lerModulo('./server-admin.ts');
    expect(admin).toContain("import 'server-only'");
    expect(admin).toContain('SUPABASE_SERVICE_ROLE_KEY');
  });
});
