'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { abaAtivaParaRota } from '@/lib/abas';
import type { ResumoPainel } from '@/lib/painel/tipos';
import { Icone, Modal } from '@/components/ui';

interface NavegacaoMobileProps {
  resumo: ResumoPainel | null;
  sair: () => Promise<void>;
}

export function NavegacaoMobile({ resumo, sair }: NavegacaoMobileProps) {
  const rota = usePathname();
  const [maisAberto, setMaisAberto] = useState(false);
  const ativa = abaAtivaParaRota(rota);
  const maisAtiva = rota === '/modelos' || rota.startsWith('/modelos/') || rota === '/numero';

  useEffect(() => {
    setMaisAberto(false);
  }, [rota]);

  return (
    <>
      <nav className="mobile-navigation" aria-label="Navegação">
        <Link
          href="/hoje"
          className="mobile-nav-item"
          aria-current={ativa === '/hoje' ? 'page' : undefined}
        >
          <Icone nome="hoje" />
          <span>Hoje</span>
        </Link>
        <Link
          href="/campanhas"
          className="mobile-nav-item"
          aria-current={ativa === '/campanhas' ? 'page' : undefined}
        >
          <Icone nome="enviar" />
          <span>Disparos</span>
        </Link>
        <Link
          href="/listas"
          className="mobile-nav-item"
          aria-current={ativa === '/listas' ? 'page' : undefined}
        >
          <Icone nome="pessoas" />
          <span>Operações</span>
        </Link>
        <Link
          href="/respostas"
          className="mobile-nav-item"
          aria-current={ativa === '/respostas' ? 'page' : undefined}
        >
          <Icone nome="conversa" />
          <span>Respostas</span>
          {resumo && resumo.respostasNovas > 0 ? (
            <span className="mobile-nav-badge">{resumo.respostasNovas}</span>
          ) : null}
        </Link>
        <button
          type="button"
          className="mobile-nav-item"
          aria-current={maisAtiva ? 'page' : undefined}
          aria-haspopup="dialog"
          aria-expanded={maisAberto}
          onClick={() => setMaisAberto(true)}
        >
          <Icone nome="grade" />
          <span>Mais</span>
        </button>
      </nav>
      <Modal
        aberto={maisAberto}
        aoFechar={() => setMaisAberto(false)}
        titulo="Mais"
        tom="marca"
        tamanho="pequeno"
      >
        <div className="menu-list">
          <Link href="/modelos" className="popover-item" onClick={() => setMaisAberto(false)}>
            <Icone nome="documento" /> Mensagens
          </Link>
          <Link href="/numero" className="popover-item" onClick={() => setMaisAberto(false)}>
            <Icone nome="celular" /> Número
          </Link>
          <div className="popover-sep" />
          <form action={sair}>
            <button type="submit" className="popover-item">
              Sair
            </button>
          </form>
        </div>
      </Modal>
    </>
  );
}
