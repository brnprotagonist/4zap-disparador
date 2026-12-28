'use client';

import { Botao, Vazio } from '@/components/ui';

export default function ErroHoje({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="ui-page" data-page="hoje">
      <Vazio
        tom="erro"
        icone="alerta"
        titulo="Não foi possível carregar o Hoje"
        descricao={
          <span role="alert" className="ui-field-error">
            {error.message || 'Erro inesperado.'}
          </span>
        }
        acoes={<Botao onClick={reset}>Tentar de novo</Botao>}
      />
    </div>
  );
}
