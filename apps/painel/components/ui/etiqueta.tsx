import type { ReactNode } from 'react';

export type TomEtiqueta = 'neutro' | 'marca' | 'sucesso' | 'info' | 'aviso' | 'perigo';

const TOM: Record<Exclude<TomEtiqueta, 'neutro'>, string> = {
  marca: 'brand',
  sucesso: 'success',
  info: 'info',
  aviso: 'warning',
  perigo: 'danger',
};

interface EtiquetaProps {
  tom?: TomEtiqueta;
  className?: string;
  children: ReactNode;
}

export function Etiqueta({ tom = 'neutro', className, children }: EtiquetaProps) {
  return (
    <span
      className={className ? `ui-badge ${className}` : 'ui-badge'}
      data-tone={tom === 'neutro' ? undefined : TOM[tom]}
    >
      {children}
    </span>
  );
}
