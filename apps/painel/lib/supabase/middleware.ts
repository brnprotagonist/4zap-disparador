import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { destinoSeguro } from './destino';

function copiarCookies(origem: NextResponse, destino: NextResponse): NextResponse {
  origem.cookies.getAll().forEach((cookie) => {
    destino.cookies.set(cookie);
  });
  return destino;
}

// Só o usuário logado que não é admin recebe o 404; quem não está logado segue a
// regra geral (redireciona para /login). Caminho que não existe: o rewrite faz o Next servir o 404 padrão, igual ao de
// qualquer rota inexistente, para quem não é admin não distinguir /admin de nada.
const CAMINHO_INEXISTENTE = '/__4zap_nao_existe';

function ehCaminhoAdmin(pathname: string): boolean {
  return ['/admin', '/api/admin'].some(
    (base) => pathname === base || pathname.startsWith(`${base}/`),
  );
}

// Falha na chamada conta como não admin.
async function souAdmin(supabase: ReturnType<typeof createServerClient>): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('sou_admin_plataforma');
    return !error && data === true;
  } catch {
    return false;
  }
}

// Protege todas as rotas: sem sessão, qualquer aba volta para /login.
// Sem variáveis do Supabase configuradas, não bloqueia (dev sem banco).
export async function updateSession(request: NextRequest) {
  const response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  if (!user && pathname !== '/login') {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', pathname);
    return copiarCookies(response, NextResponse.redirect(loginUrl));
  }

  if (user && ehCaminhoAdmin(pathname) && !(await souAdmin(supabase))) {
    const inexistente = request.nextUrl.clone();
    inexistente.pathname = CAMINHO_INEXISTENTE;
    inexistente.search = '';
    return copiarCookies(response, NextResponse.rewrite(inexistente));
  }

  if (user && pathname === '/login') {
    const destinoUrl = request.nextUrl.clone();
    destinoUrl.pathname = destinoSeguro(request.nextUrl.searchParams.get('next'));
    destinoUrl.search = '';
    return copiarCookies(response, NextResponse.redirect(destinoUrl));
  }

  return response;
}
