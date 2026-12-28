import type { ReactNode } from 'react';

export type NomeIcone =
  | 'hoje'
  | 'enviar'
  | 'pessoas'
  | 'documento'
  | 'conversa'
  | 'celular'
  | 'grade'
  | 'mais'
  | 'seta-direita'
  | 'seta-esquerda'
  | 'check'
  | 'importar'
  | 'buscar'
  | 'bandeira'
  | 'cadeado'
  | 'sol'
  | 'alerta'
  | 'fechar'
  | 'play'
  | 'whatsapp'
  | 'check-circulo';

const DESENHOS: Record<NomeIcone, ReactNode> = {
  hoje: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20h14V9.5" />
      <path d="M10 20v-5h4v5" />
    </>
  ),
  enviar: (
    <>
      <path d="M4 12 20 4l-4 16-4-7Z" />
      <path d="m12 13 8-9" />
    </>
  ),
  pessoas: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" />
    </>
  ),
  documento: (
    <>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z" />
      <path d="M14 3v6h6" />
    </>
  ),
  conversa: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />,
  celular: (
    <>
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <path d="M11 18h2" />
    </>
  ),
  grade: (
    <>
      <rect x="4" y="4" width="6" height="6" rx="1.5" />
      <rect x="14" y="4" width="6" height="6" rx="1.5" />
      <rect x="4" y="14" width="6" height="6" rx="1.5" />
      <rect x="14" y="14" width="6" height="6" rx="1.5" />
    </>
  ),
  mais: <path d="M12 5v14M5 12h14" />,
  'seta-direita': <path d="M5 12h14M12 5l7 7-7 7" />,
  'seta-esquerda': <path d="M19 12H5M12 19l-7-7 7-7" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  importar: (
    <>
      <path d="M12 16V4M6 10l6-6 6 6" />
      <path d="M4 20h16" />
    </>
  ),
  buscar: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  bandeira: <path d="M5 21V4h11l-2 4 2 4H5" />,
  cadeado: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  sol: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  alerta: (
    <>
      <path d="M12 3 2 21h20Z" />
      <path d="M12 10v5M12 18h.01" />
    </>
  ),
  fechar: <path d="M18 6 6 18M6 6l12 12" />,
  play: <path d="M7 4.5v15l12-7.5Z" fill="currentColor" />,
  whatsapp: (
    <>
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
      <path d="M9 9.2c0 3.2 2.6 5.8 5.8 5.8l1-1.6-2-1-1 1a3.6 3.6 0 0 1-2.2-2.2l1-1-1-2Z" />
    </>
  ),
  'check-circulo': (
    <>
      <circle cx="24" cy="24" r="22" />
      <path d="m14.5 24.5 6.5 6.5 12.5-13" />
    </>
  ),
};

interface IconeProps {
  nome: NomeIcone;
  className?: string;
}

export function Icone({ nome, className }: IconeProps) {
  const classes = className ? `${className}` : undefined;
  if (nome === 'check-circulo') {
    return (
      <svg
        className={classes ? `done-check ${classes}` : 'done-check'}
        viewBox="0 0 48 48"
        aria-hidden="true"
      >
        {DESENHOS[nome]}
      </svg>
    );
  }
  return (
    <svg
      className={classes ? `ui-icon ${classes}` : 'ui-icon'}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {DESENHOS[nome]}
    </svg>
  );
}
