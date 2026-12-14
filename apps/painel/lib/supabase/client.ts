import { createBrowserClient } from '@supabase/ssr';

// Cliente do navegador: usa só a chave anon. Nunca importe daqui a
// service_role — o cliente administrativo fica em ./server-admin (server-only).
export function createSupabaseBrowserClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
  );
}
