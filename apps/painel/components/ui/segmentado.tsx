import type { ReactNode } from 'react';

export interface OpcaoSegmentado<T extends string> {
  valor: T;
  rotulo: ReactNode;
}

interface SegmentadoProps<T extends string> {
  rotulo: string;
  opcoes: readonly OpcaoSegmentado<T>[];
  valor: T;
  aoEscolher: (valor: T) => void;
  preencher?: boolean;
  className?: string;
}

export function Segmentado<T extends string>({
  rotulo,
  opcoes,
  valor,
  aoEscolher,
  preencher = false,
  className,
}: SegmentadoProps<T>) {
  return (
    <div
      className={className ? `ui-tablist ${className}` : 'ui-tablist'}
      role="group"
      aria-label={rotulo}
      style={preencher ? { display: 'flex', width: '100%' } : undefined}
    >
      {opcoes.map((opcao) => (
        <button
          key={opcao.valor}
          type="button"
          className="ui-tab"
          aria-pressed={opcao.valor === valor}
          onClick={() => aoEscolher(opcao.valor)}
          style={preencher ? { flex: 1, justifyContent: 'center', textAlign: 'center' } : undefined}
        >
          {opcao.rotulo}
        </button>
      ))}
    </div>
  );
}
