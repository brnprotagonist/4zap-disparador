import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Icone, type NomeIcone } from './icone';

type Variante =
  'padrao' | 'primario' | 'sucesso' | 'suave' | 'fantasma' | 'perigo' | 'perigo-fantasma';
type Tamanho = 'padrao' | 'pequeno' | 'grande';

const VARIANTE: Record<Exclude<Variante, 'padrao'>, string> = {
  primario: 'primary',
  sucesso: 'success',
  suave: 'soft',
  fantasma: 'ghost',
  perigo: 'danger',
  'perigo-fantasma': 'danger-ghost',
};

const TAMANHO: Record<Exclude<Tamanho, 'padrao'>, string> = {
  pequeno: 'sm',
  grande: 'lg',
};

interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante;
  tamanho?: Tamanho;
  icone?: NomeIcone;
  pendente?: boolean;
  bloco?: boolean;
  children?: ReactNode;
}

export function Botao({
  variante = 'padrao',
  tamanho = 'padrao',
  icone,
  pendente = false,
  bloco = false,
  disabled,
  type = 'button',
  children,
  ...resto
}: BotaoProps) {
  return (
    <button
      {...resto}
      type={type}
      className="ui-button"
      data-variant={variante === 'padrao' ? undefined : VARIANTE[variante]}
      data-size={tamanho === 'padrao' ? undefined : TAMANHO[tamanho]}
      data-block={bloco ? '' : undefined}
      disabled={disabled || pendente}
      aria-busy={pendente || undefined}
    >
      {icone ? <Icone nome={icone} /> : null}
      {children}
    </button>
  );
}
