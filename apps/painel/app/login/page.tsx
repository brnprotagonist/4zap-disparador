'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Botao, Campo, Cartao } from '@/components/ui';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { destinoSeguro } from '@/lib/supabase/destino';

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
    <main className="casca-centro">
      <Cartao className="login-card">
        <span className="login-marca">4zap</span>
        <h1 className="login-titulo">Entrar no 4zap</h1>
        <form className="login-form" onSubmit={entrar}>
          <Campo rotulo="E-mail" htmlFor="email">
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              className="ui-input"
              required
              value={email}
              onChange={(evento) => setEmail(evento.target.value)}
            />
          </Campo>
          <Campo rotulo="Senha" htmlFor="senha">
            <input
              id="senha"
              name="senha"
              type="password"
              autoComplete="current-password"
              className="ui-input"
              required
              value={senha}
              onChange={(evento) => setSenha(evento.target.value)}
            />
          </Campo>
          {erro ? (
            <p className="ui-field-error" role="alert">
              {erro}
            </p>
          ) : null}
          <Botao type="submit" variante="primario" tamanho="grande" bloco pendente={enviando}>
            Entrar
          </Botao>
        </form>
      </Cartao>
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
