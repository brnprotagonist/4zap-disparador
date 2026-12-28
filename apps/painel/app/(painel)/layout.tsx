import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { Cabecalho } from '@/components/casca/cabecalho';
import { NavegacaoLateral } from '@/components/casca/navegacao-lateral';
import { NavegacaoMobile } from '@/components/casca/navegacao-mobile';
import { Botao, Vazio } from '@/components/ui';
import { ehAdminPlataforma } from '@/lib/admin/servidor';
import { contaTemRecursoOuNao, MENSAGEM_CONTA_BLOQUEADA } from '@/lib/conta/acesso';
import type { Recurso } from '@/lib/conta/recursos';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import { obterNomeDaConta } from '@/lib/painel/conta';
import { obterResumoPainel } from '@/lib/painel/resumo';
import type { ResumoPainel } from '@/lib/painel/tipos';
import { createSupabaseServerClient, getUsuarioAtual } from '@/lib/supabase/server';

async function sair() {
  'use server';
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}

async function conferirAdminPlataforma(usuarioId: string): Promise<boolean> {
  try {
    return await ehAdminPlataforma(usuarioId);
  } catch {
    return false;
  }
}

export default async function LayoutPainel({ children }: { children: ReactNode }) {
  const usuario = await getUsuarioAtual();
  if (!usuario) {
    redirect('/login');
  }

  const conta = await obterContaIdDoUsuario(usuario.id);
  if (conta.situacao === 'bloqueada') {
    return (
      <main className="casca-centro">
        <Vazio
          tom="bloqueio"
          icone="cadeado"
          titulo={MENSAGEM_CONTA_BLOQUEADA}
          acoes={
            <form action={sair}>
              <Botao type="submit" variante="fantasma">
                Sair
              </Botao>
            </form>
          }
        />
      </main>
    );
  }

  const recursos: Recurso[] = [];
  if (conta.situacao === 'ok' && (await contaTemRecursoOuNao(conta.contaId, 'busca_cnpj'))) {
    recursos.push('busca_cnpj');
  }
  void recursos;

  const contaNome = conta.situacao === 'ok' ? await obterNomeDaConta(conta.contaId) : 'Conta';
  let resumo: ResumoPainel | null = null;
  if (conta.situacao === 'ok') {
    try {
      resumo = await obterResumoPainel(conta.contaId);
    } catch (causa) {
      console.error(
        `[painel] Falha ao carregar o resumo da Conta: ${causa instanceof Error ? causa.message : 'erro desconhecido'}`,
      );
    }
  }
  const email = usuario.email ?? '';
  const ehAdmin = await conferirAdminPlataforma(usuario.id);

  return (
    <>
      <div className="app-shell" data-menu="open">
        <NavegacaoLateral contaNome={contaNome} resumo={resumo} />
        <div className="app-main">
          <div className="app-main-inner">
            <Cabecalho
              contaNome={contaNome}
              resumo={resumo}
              email={email}
              ehAdmin={ehAdmin}
              sair={sair}
            />
            <main id="main">{children}</main>
          </div>
        </div>
      </div>
      <NavegacaoMobile resumo={resumo} sair={sair} />
    </>
  );
}
