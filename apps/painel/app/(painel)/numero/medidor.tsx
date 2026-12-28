'use client';

import { Progresso } from '@/components/ui';
import type { Medida } from '@/lib/numero/tela';
import estilos from './numero.module.css';

function formatarNumero(valor: number): string {
  return valor.toLocaleString('pt-BR');
}

interface MedidorProps {
  rotulo: string;
  medida: Medida;
  textoAusente?: string;
}

export function Medidor({ rotulo, medida, textoAusente = 'não lido' }: MedidorProps) {
  const ausente = medida.valor === null;
  return (
    <div className="ui-metric">
      <span className="ui-metric-label">{rotulo}</span>
      <span className={ausente ? `ui-metric-value ${estilos.ausente}` : 'ui-metric-value'}>
        {ausente ? (
          textoAusente
        ) : (
          <>
            {formatarNumero(medida.valor ?? 0)} <small>de {formatarNumero(medida.limite)}</small>
          </>
        )}
      </span>
      <div
        role="progressbar"
        aria-label={rotulo}
        aria-valuemin={0}
        aria-valuemax={ausente ? medida.limite : Math.max(medida.limite, medida.valor ?? 0)}
        aria-valuenow={ausente ? undefined : (medida.valor ?? undefined)}
        aria-valuetext={
          ausente
            ? textoAusente
            : `${formatarNumero(medida.valor ?? 0)} de ${formatarNumero(medida.limite)}`
        }
      >
        <Progresso porcentagem={medida.porcentagem ?? 0} />
      </div>
    </div>
  );
}
