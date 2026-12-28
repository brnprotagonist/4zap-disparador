'use client';

import { useEffect, useRef, useState } from 'react';
import { Avatar, Icone } from '@/components/ui';

interface MenuPerfilProps {
  email: string;
  sair: () => Promise<void>;
}

function nomeDoAvatar(email: string): string {
  const local = email.split('@')[0] ?? '';
  return local.replace(/[._-]+/g, ' ').trim() || 'Perfil';
}

export function MenuPerfil({ email, sair }: MenuPerfilProps) {
  const [aberto, setAberto] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const gatilho = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!aberto) return;
    function aoClicarFora(evento: PointerEvent) {
      if (container.current && !container.current.contains(evento.target as Node)) {
        setAberto(false);
      }
    }
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === 'Escape') {
        setAberto(false);
        gatilho.current?.focus();
      }
    }
    document.addEventListener('pointerdown', aoClicarFora);
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('pointerdown', aoClicarFora);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto]);

  return (
    <div className="casca-menu" ref={container}>
      <button
        ref={gatilho}
        type="button"
        className="profile-trigger"
        aria-label="Perfil"
        aria-haspopup="menu"
        aria-expanded={aberto}
        onClick={() => setAberto((valor) => !valor)}
      >
        <Avatar nome={nomeDoAvatar(email)} />
      </button>
      {aberto ? (
        <div className="popover" role="menu" aria-label="Perfil">
          <div className="popover-head">
            <span>{email}</span>
          </div>
          <div className="popover-sep" />
          <form action={sair}>
            <button type="submit" className="popover-item" role="menuitem">
              <Icone nome="fechar" /> Sair
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
