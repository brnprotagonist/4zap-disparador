import type { ReactNode } from 'react';

interface CartaoProps {
  className?: string;
  children: ReactNode;
}

export function Cartao({ className, children }: CartaoProps) {
  return <div className={className ? `ui-surface ${className}` : 'ui-surface'}>{children}</div>;
}
