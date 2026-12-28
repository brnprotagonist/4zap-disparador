'use client';

import { Botao, Icone, Modal } from '@/components/ui';
import { textoSucessoDisparo } from '@/lib/campanhas/tela';

interface ModalSucessoDisparoProps {
  quantidade: number;
  primeiroDia: string;
  aoFechar: () => void;
}

export function ModalSucessoDisparo({
  quantidade,
  primeiroDia,
  aoFechar,
}: ModalSucessoDisparoProps) {
  const texto = textoSucessoDisparo(quantidade, primeiroDia);
  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Disparo criado"
      tom="sucesso"
      tamanho="pequeno"
      rodape={
        <Botao variante="primario" onClick={aoFechar}>
          Ver disparos
        </Botao>
      }
    >
      <div className="success-step" role="status">
        <span className="success-mark">
          <Icone nome="check-circulo" />
        </span>
        <h3>{texto.titulo}</h3>
        <p>{texto.detalhe}</p>
      </div>
    </Modal>
  );
}
