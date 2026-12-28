import Link from 'next/link';
import { Icone } from '@/components/ui';
import type { ResumoPainel } from '@/lib/painel/tipos';
import estilos from './cabecalho.module.css';
import { MenuPerfil } from './menu-perfil';

interface CabecalhoProps {
  contaNome: string;
  resumo: ResumoPainel | null;
  email: string;
  ehAdmin: boolean;
  sair: () => Promise<void>;
}

export function Cabecalho({ contaNome, resumo, email, ehAdmin, sair }: CabecalhoProps) {
  const pendencias = resumo
    ? resumo.pendencias.filter(
        (pendencia) => pendencia.tipo === 'envio_incerto' || pendencia.tipo === 'campanha_pausada',
      ).length
    : 0;

  return (
    <header className={`app-header ${estilos.cabecalho}`}>
      <div className="company-heading">
        <strong>{contaNome}</strong>
      </div>
      <div className="header-actions">
        {pendencias > 0 ? (
          <Link href="/hoje?pendencias=1" className="waiting-pill">
            <span className="attn-dot" aria-hidden="true" />
            <span>
              <span className="tnum">{pendencias}</span>{' '}
              <span className="long">{pendencias === 1 ? 'pendência' : 'pendências'}</span>
            </span>
            <span className="go">
              Resolver <Icone nome="seta-direita" />
            </span>
          </Link>
        ) : null}
        <MenuPerfil email={email} ehAdmin={ehAdmin} sair={sair} />
      </div>
    </header>
  );
}
