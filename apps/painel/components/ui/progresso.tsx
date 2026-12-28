interface ProgressoProps {
  porcentagem: number;
  className?: string;
}

export function Progresso({ porcentagem, className }: ProgressoProps) {
  const valor = Math.max(0, Math.min(100, Number.isFinite(porcentagem) ? porcentagem : 0));
  return (
    <div className={className ? `progress ${className}` : 'progress'} aria-hidden="true">
      <i style={{ width: `${valor}%` }} />
    </div>
  );
}
