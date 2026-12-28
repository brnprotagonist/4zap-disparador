import type { ReactNode } from 'react';

interface ListaLinhasProps {
  className?: string;
  children: ReactNode;
}

export function ListaLinhas({ className, children }: ListaLinhasProps) {
  return <ul className={className ? `ui-list ${className}` : 'ui-list'}>{children}</ul>;
}
