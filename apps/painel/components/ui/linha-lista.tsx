import type { ReactNode } from 'react';

interface LinhaListaProps {
  className?: string;
  children: ReactNode;
}

/** Linha de lista: <li> com o .ui-list-row do desenho. */
export function LinhaLista({ className, children }: LinhaListaProps) {
  return (
    <li>
      <div className={className ? `ui-list-row ${className}` : 'ui-list-row'}>{children}</div>
    </li>
  );
}
