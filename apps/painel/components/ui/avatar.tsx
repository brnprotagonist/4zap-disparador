import { iniciaisDoNome, tomDoNome, type TomAvatar } from './avatar-utils';

export { iniciaisDoNome, tomDoNome, type TomAvatar };

interface AvatarProps {
  nome: string;
  tamanho?: 'padrao' | 'pequeno' | 'grande';
  className?: string;
}

const TAMANHO = { pequeno: 'sm', grande: 'lg' } as const;

export function Avatar({ nome, tamanho = 'padrao', className }: AvatarProps) {
  return (
    <span
      className={className ? `avatar ${className}` : 'avatar'}
      data-tone={tomDoNome(nome)}
      data-size={tamanho === 'padrao' ? undefined : TAMANHO[tamanho]}
      aria-hidden="true"
    >
      {iniciaisDoNome(nome)}
    </span>
  );
}
