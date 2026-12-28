import type { ReactNode } from 'react';

type TomAviso = 'padrao' | 'sucesso' | 'marca';

const TOM: Record<Exclude<TomAviso, 'padrao'>, string> = {
  sucesso: 'success',
  marca: 'brand',
};

interface AvisoProps {
  texto: ReactNode | null;
  tom?: TomAviso;
}

export function Aviso({ texto, tom = 'padrao' }: AvisoProps) {
  return (
    <div className="ui-toast-region" role="status" aria-live="polite">
      {texto ? (
        <div className="ui-toast" data-tone={tom === 'padrao' ? undefined : TOM[tom]}>
          {texto}
        </div>
      ) : null}
    </div>
  );
}
