'use client';

import { useState, type ReactNode } from 'react';
import { Botao, Modal } from '@/components/ui';

interface ModalConfirmacaoProps {
  titulo: string;
  texto: ReactNode;
  nomeOk: string;
  tom?: 'perigo' | 'aviso';
  aoVoltar: () => void;
  /** Deve lançar Error quando a API recusar; o erro aparece dentro do pop-up. */
  aoConfirmar: () => Promise<void>;
}

export function ModalConfirmacao({
  titulo,
  texto,
  nomeOk,
  tom = 'aviso',
  aoVoltar,
  aoConfirmar,
}: ModalConfirmacaoProps) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function confirmar() {
    if (enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      await aoConfirmar();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível mudar o disparo.');
      setEnviando(false);
    }
  }

  return (
    <Modal
      aberto
      aoFechar={enviando ? () => undefined : aoVoltar}
      titulo={titulo}
      icone="alerta"
      tom={tom === 'perigo' ? 'perigo' : 'aviso'}
      tamanho="pequeno"
      rodape={
        <>
          <Botao variante="fantasma" onClick={aoVoltar} disabled={enviando}>
            Voltar
          </Botao>
          <Botao
            variante={tom === 'perigo' ? 'perigo' : 'primario'}
            onClick={() => void confirmar()}
            pendente={enviando}
          >
            {nomeOk}
          </Botao>
        </>
      }
    >
      <p className="lead">{texto}</p>
      {erro ? (
        <p className="ui-field-error" role="alert">
          {erro}
        </p>
      ) : null}
    </Modal>
  );
}
