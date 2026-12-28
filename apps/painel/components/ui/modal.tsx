'use client';

import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import { Icone, type NomeIcone } from './icone';
import estilos from './modal.module.css';

type TomModal = 'marca' | 'sucesso' | 'aviso' | 'perigo' | 'info';
type TamanhoModal = 'pequeno' | 'medio' | 'grande';

const TOM: Record<TomModal, string> = {
  marca: 'brand',
  sucesso: 'success',
  aviso: 'warning',
  perigo: 'danger',
  info: 'info',
};

const TAMANHO: Record<TamanhoModal, string> = {
  pequeno: 'sm',
  medio: 'md',
  grande: 'lg',
};

interface ModalProps {
  aberto: boolean;
  aoFechar: () => void;
  titulo: ReactNode;
  icone?: NomeIcone;
  tom?: TomModal;
  tamanho?: TamanhoModal;
  aoEnviar?: (evento: FormEvent<HTMLFormElement>) => void;
  rodape?: ReactNode;
  children?: ReactNode;
}

// Modal em <dialog> nativo: Esc fecha, o foco fica preso no diálogo e volta
// para quem abriu ao fechar.
export function Modal({
  aberto,
  aoFechar,
  titulo,
  icone,
  tom = 'marca',
  tamanho = 'medio',
  aoEnviar,
  rodape,
  children,
}: ModalProps) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const tituloId = useId();

  useEffect(() => {
    if (!aberto) return;
    const elemento = dialogo.current;
    const focoAnterior =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (elemento && !elemento.open) {
      elemento.showModal();
      elemento.scrollTop = 0;
      const corpo = elemento.querySelector<HTMLElement>('.modal-body');
      if (corpo) corpo.scrollTop = 0;
    }
    return () => {
      if (elemento?.open) elemento.close();
      if (focoAnterior?.isConnected) focoAnterior.focus({ preventScroll: true });
    };
  }, [aberto]);

  if (!aberto) return null;

  const conteudo = (
    <>
      <div className="modal-glow" aria-hidden="true" />
      <div className="modal-head">
        {icone ? (
          <span className="modal-icon" data-tone={TOM[tom]} aria-hidden="true">
            <Icone nome={icone} />
          </span>
        ) : null}
        <div className="modal-titles" style={{ alignSelf: 'center' }}>
          <h2 id={tituloId}>{titulo}</h2>
        </div>
        <button
          type="button"
          className="icon-button modal-close"
          onClick={aoFechar}
          aria-label="Fechar"
        >
          <Icone nome="fechar" />
        </button>
      </div>
      {aoEnviar ? (
        <form onSubmit={aoEnviar} style={{ display: 'contents' }}>
          <div className="modal-body">{children}</div>
          {rodape ? <div className="modal-foot">{rodape}</div> : null}
        </form>
      ) : (
        <>
          <div className="modal-body">{children}</div>
          {rodape ? <div className="modal-foot">{rodape}</div> : null}
        </>
      )}
    </>
  );

  return (
    <dialog
      ref={dialogo}
      className={`modal ${estilos.dialogo}`}
      data-tone={TOM[tom]}
      data-size={TAMANHO[tamanho]}
      aria-labelledby={tituloId}
      // O modo estrito fecha e reabre o diálogo na montagem, e o evento `close`
      // chega depois da reabertura: com o diálogo aberto, ele não conta.
      onClose={(evento) => {
        if (!evento.currentTarget.open) aoFechar();
      }}
      onCancel={(evento) => {
        evento.preventDefault();
        aoFechar();
      }}
      onClick={(evento) => {
        if (evento.target === evento.currentTarget) aoFechar();
      }}
    >
      {conteudo}
    </dialog>
  );
}
