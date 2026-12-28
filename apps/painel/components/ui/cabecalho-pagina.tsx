import type { ReactNode } from 'react';

interface CabecalhoPaginaProps {
  titulo: ReactNode;
  descricao?: ReactNode;
  acoes?: ReactNode;
}

export function CabecalhoPagina({ titulo, descricao, acoes }: CabecalhoPaginaProps) {
  return (
    <div className="ui-page-head">
      <div className="ui-page-copy">
        <h1 className="ui-page-title">{titulo}</h1>
        {descricao ? <p className="ui-page-description">{descricao}</p> : null}
      </div>
      {acoes ? <div className="ui-page-actions">{acoes}</div> : null}
    </div>
  );
}
