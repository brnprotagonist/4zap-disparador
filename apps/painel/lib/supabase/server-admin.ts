import 'server-only';

import { createClient } from '@supabase/supabase-js';

// Cliente administrativo: usa a SUPABASE_SERVICE_ROLE_KEY, que ignora o RLS.
// Só pode ser importado de código de servidor (backend). O navegador nunca
// chega aqui: este módulo importa 'server-only' e quebra se entrar no bundle
// do cliente. Veja o teste de isolamento em ./isolation.test.ts.
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    throw new Error(
      'Supabase administrativo não configurado: defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.',
    );
  }
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
