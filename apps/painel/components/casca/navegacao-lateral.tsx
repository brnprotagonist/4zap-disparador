'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { abaAtivaParaRota, abasVisiveis, type Aba } from '@/lib/abas';
import type { ResumoPainel } from '@/lib/painel/tipos';
import { Icone, iniciaisDoNome, type NomeIcone } from '@/components/ui';

const ICONE_POR_ABA: Record<string, NomeIcone> = {
  '/hoje': 'hoje',
  '/campanhas': 'enviar',
  '/listas': 'pessoas',
  '/modelos': 'documento',
  '/respostas': 'conversa',
  '/numero': 'celular',
};

function StatusEnvio({ resumo }: { resumo: ResumoPainel }) {
  const enviando = resumo.estado === 'enviando';
  const rotulo =
    resumo.estado === 'enviando'
      ? 'Enviando'
      : resumo.estado === 'pausado'
        ? 'Envios pausados'
        : 'Envios parados';
  const hoje =
    resumo.limiteHoje === null
      ? `${resumo.enviadasHoje} hoje`
      : `${resumo.enviadasHoje} de ${resumo.limiteHoje} hoje`;
  return (
    <div className="app-sidebar-status">
      {enviando ? (
        <span className="live-pulse" style={{ marginTop: 3 }} aria-hidden="true" />
      ) : (
        <span className="attn-dot" style={{ marginTop: 4 }} aria-hidden="true" />
      )}
      <div className="app-sidebar-status-copy">
        <strong style={enviando ? undefined : { color: 'var(--ui-warning-ink)' }}>{rotulo}</strong>
        {hoje}
      </div>
    </div>
  );
}

interface NavegacaoLateralProps {
  contaNome: string;
  resumo: ResumoPainel | null;
}

export function NavegacaoLateral({ contaNome, resumo }: NavegacaoLateralProps) {
  const rota = usePathname();
  const ativa = abaAtivaParaRota(rota);
  const abas: readonly Aba[] = abasVisiveis([]);

  return (
    <aside className="app-sidebar" aria-label="Menu principal">
      <div className="app-sidebar-top">
        <span className="app-sidebar-brand">
          <span
            style={{
              display: 'block',
              fontSize: 24,
              lineHeight: 1,
              fontWeight: 700,
              letterSpacing: '-.02em',
              color: '#10182B',
            }}
          >
            4zap
          </span>
        </span>
      </div>
      <div className="app-sidebar-company">
        <span className="company-avatar" aria-hidden="true">
          {iniciaisDoNome(contaNome)}
        </span>
        <span className="app-sidebar-company-name">
          <strong>{contaNome}</strong>
        </span>
      </div>
      <nav className="app-nav" aria-label="Páginas">
        {abas.map((aba) => (
          <Link
            key={aba.href}
            href={aba.href}
            className="app-nav-item"
            aria-current={ativa === aba.href ? 'page' : undefined}
          >
            <Icone nome={ICONE_POR_ABA[aba.href] ?? 'hoje'} />
            <span className="app-nav-label">{aba.rotulo}</span>
            {aba.href === '/respostas' && resumo && resumo.respostasNovas > 0 ? (
              <span className="app-nav-badge">{resumo.respostasNovas}</span>
            ) : null}
          </Link>
        ))}
      </nav>
      {resumo ? <StatusEnvio resumo={resumo} /> : null}
    </aside>
  );
}
