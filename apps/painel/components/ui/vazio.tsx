import type { ReactNode } from 'react';
import { Icone, type NomeIcone } from './icone';

type TomVazio = 'marca' | 'erro' | 'sucesso' | 'bloqueio';

const TOM: Record<Exclude<TomVazio, 'marca'>, string> = {
  erro: 'error',
  sucesso: 'success',
  bloqueio: 'lock',
};

interface VazioProps {
  titulo: ReactNode;
  icone?: NomeIcone;
  tom?: TomVazio;
  descricao?: ReactNode;
  acoes?: ReactNode;
}

export function Vazio({ titulo, icone, tom = 'marca', descricao, acoes }: VazioProps) {
  return (
    <div className="ui-state-card" data-tone={tom === 'marca' ? undefined : TOM[tom]}>
      {icone ? (
        <span className="ui-state-icon" aria-hidden="true">
          <Icone nome={icone} />
        </span>
      ) : null}
      <h2 className="ui-state-title">{titulo}</h2>
      {descricao ? <p className="ui-state-description">{descricao}</p> : null}
      {acoes ? <div className="ui-state-actions">{acoes}</div> : null}
    </div>
  );
}
