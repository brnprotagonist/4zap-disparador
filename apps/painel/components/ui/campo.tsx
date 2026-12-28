import type { ReactNode } from 'react';

interface CampoProps {
  rotulo: ReactNode;
  htmlFor?: string;
  dica?: ReactNode;
  erro?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Campo({ rotulo, htmlFor, dica, erro, className, children }: CampoProps) {
  return (
    <div
      className={className ? `ui-field ${className}` : 'ui-field'}
      data-invalid={erro ? 'true' : undefined}
    >
      {htmlFor ? (
        <label className="ui-field-label" htmlFor={htmlFor}>
          {rotulo}
        </label>
      ) : (
        <span className="ui-field-label">{rotulo}</span>
      )}
      {children}
      {dica ? <span className="ui-field-hint">{dica}</span> : null}
      {erro ? (
        <p className="ui-field-error" role="alert">
          {erro}
        </p>
      ) : null}
    </div>
  );
}
