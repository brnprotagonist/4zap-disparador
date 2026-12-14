'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

function destinoSeguro(valor: string | null): string {
  if (valor && valor.startsWith('/') && !valor.startsWith('//') && valor !== '/login') {
    return valor;
  }
  return '/empresas';
}

function FormularioLogin() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
      if (error) {
        setErro('E-mail ou senha inválidos.');
        return;
      }
      router.replace(destinoSeguro(searchParams.get('next')));
      router.refresh();
    } catch {
      setErro('Não foi possível entrar. Verifique a configuração do Supabase.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main>
      <h1>Entrar no 4zap</h1>
      <form onSubmit={entrar}>
        <p>
          <label htmlFor="email">E-mail</label>{' '}
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(evento) => setEmail(evento.target.value)}
          />
        </p>
        <p>
          <label htmlFor="senha">Senha</label>{' '}
          <input
            id="senha"
            name="senha"
            type="password"
            autoComplete="current-password"
            required
            value={senha}
            onChange={(evento) => setSenha(evento.target.value)}
          />
        </p>
        {erro ? <p role="alert">{erro}</p> : null}
        <button type="submit" disabled={enviando}>
          Entrar
        </button>
      </form>
    </main>
  );
}

export default function PaginaLogin() {
  return (
    <Suspense>
      <FormularioLogin />
    </Suspense>
  );
}
