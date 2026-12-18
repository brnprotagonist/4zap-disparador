'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

interface Props {
  contaId: string;
  nome: string;
  bloqueada: boolean;
  buscaLigada: boolean;
}

export default function AcoesConta({ contaId, nome, bloqueada, buscaLigada }: Props) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function enviar(caminho: 'bloqueio' | 'recursos', corpo: Record<string, unknown>) {
    setOcupado(true);
    setErro(null);
    try {
      const resposta = await fetch(`/api/admin/contas/${contaId}/${caminho}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(corpo),
      });
      if (!resposta.ok) {
        const dados = (await resposta.json().catch(() => ({}))) as { erro?: string };
        setErro(dados.erro ?? 'Não foi possível salvar.');
        return;
      }
      router.refresh();
    } catch {
      setErro('Não foi possível salvar.');
    } finally {
      setOcupado(false);
    }
  }

  function alternarBloqueio() {
    if (!bloqueada) {
      const confirmado = window.confirm(
        `Bloquear a Conta "${nome}"? Os usuários dela deixam de usar o painel e os envios dela ficam parados na fila até você desbloquear.`,
      );
      if (!confirmado) return;
    }
    void enviar('bloqueio', { bloquear: !bloqueada });
  }

  return (
    <>
      <button type="button" disabled={ocupado} onClick={alternarBloqueio}>
        {bloqueada ? 'Desbloquear' : 'Bloquear'}
      </button>{' '}
      <button
        type="button"
        disabled={ocupado}
        onClick={() => void enviar('recursos', { recurso: 'busca_cnpj', ativo: !buscaLigada })}
      >
        {buscaLigada ? 'Desligar busca' : 'Ligar busca'}
      </button>
      {erro ? <p role="alert">{erro}</p> : null}
    </>
  );
}
