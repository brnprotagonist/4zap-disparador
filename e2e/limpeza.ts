// Apaga no banco demo só o que um cenário criou, pela sessão do próprio
// usuário E2E: o RLS limita o DELETE à Conta dele, e cada filtro é exato
// (nome ou valor com o carimbo de tempo do teste), nunca um delete amplo.

interface SessaoE2E {
  url: string;
  anonKey: string;
  accessToken: string;
}

async function abrirSessao(email: string, senha: string): Promise<SessaoE2E> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Limpeza E2E: NEXT_PUBLIC_SUPABASE_URL ou NEXT_PUBLIC_SUPABASE_ANON_KEY ausente.',
    );
  }
  const resposta = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: senha }),
  });
  if (!resposta.ok) {
    throw new Error(`Limpeza E2E: login recusado (HTTP ${resposta.status}).`);
  }
  const corpo = (await resposta.json()) as { access_token?: string };
  if (!corpo.access_token) {
    throw new Error('Limpeza E2E: login sem access_token.');
  }
  return { url, anonKey, accessToken: corpo.access_token };
}

async function apagar(
  sessao: SessaoE2E,
  tabela: string,
  filtros: Readonly<Record<string, string>>,
): Promise<number> {
  if (Object.keys(filtros).length === 0) {
    throw new Error(`Limpeza E2E: DELETE em ${tabela} sem filtro recusado.`);
  }
  const busca = Object.entries(filtros)
    .map(([coluna, valor]) => `${encodeURIComponent(coluna)}=eq.${encodeURIComponent(valor)}`)
    .join('&');
  const resposta = await fetch(`${sessao.url}/rest/v1/${tabela}?${busca}`, {
    method: 'DELETE',
    headers: {
      apikey: sessao.anonKey,
      authorization: `Bearer ${sessao.accessToken}`,
      prefer: 'return=representation',
    },
  });
  if (!resposta.ok) {
    throw new Error(`Limpeza E2E: DELETE em ${tabela} falhou (HTTP ${resposta.status}).`);
  }
  return ((await resposta.json()) as unknown[]).length;
}

export interface AlvoLimpeza {
  tabela: string;
  filtros: Readonly<Record<string, string>>;
}

/** Apaga cada alvo, na ordem dada, e devolve quantas linhas saíram de cada tabela. */
export async function limparCriadosPeloE2E(
  email: string,
  senha: string,
  alvos: readonly AlvoLimpeza[],
): Promise<Record<string, number>> {
  if (alvos.some((alvo) => Object.keys(alvo.filtros).length === 0)) {
    throw new Error('Limpeza E2E: alvo sem filtro recusado.');
  }
  const sessao = await abrirSessao(email, senha);
  const apagadas: Record<string, number> = {};
  for (const alvo of alvos) {
    apagadas[alvo.tabela] =
      (apagadas[alvo.tabela] ?? 0) + (await apagar(sessao, alvo.tabela, alvo.filtros));
  }
  return apagadas;
}
