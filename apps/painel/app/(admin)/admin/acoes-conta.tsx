'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Botao, Modal } from '@/components/ui';
import estilos from './admin.module.css';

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
  const [confirmando, setConfirmando] = useState(false);

  async function enviar(
    caminho: 'bloqueio' | 'recursos',
    corpo: Record<string, unknown>,
  ): Promise<void> {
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

  function pedirBloqueio() {
    setErro(null);
    setConfirmando(true);
  }

  async function confirmarBloqueio() {
    await enviar('bloqueio', { bloquear: true });
    setConfirmando(false);
  }

  return (
    <>
      <div className={estilos.acoes}>
        <Botao
          variante={bloqueada ? 'padrao' : 'perigo'}
          disabled={ocupado}
          onClick={bloqueada ? () => void enviar('bloqueio', { bloquear: false }) : pedirBloqueio}
        >
          {bloqueada ? 'Desbloquear' : 'Bloquear'}
        </Botao>
        <Botao
          disabled={ocupado}
          onClick={() => void enviar('recursos', { recurso: 'busca_cnpj', ativo: !buscaLigada })}
        >
          {buscaLigada ? 'Desligar busca' : 'Ligar busca'}
        </Botao>
        {erro ? (
          <p className={`ui-field-error ${estilos.erroAcao}`} role="alert">
            {erro}
          </p>
        ) : null}
      </div>
      {!bloqueada && confirmando ? (
        <Modal
          aberto
          aoFechar={ocupado ? () => undefined : () => setConfirmando(false)}
          titulo={`Bloquear a Conta "${nome}"?`}
          icone="alerta"
          tom="perigo"
          tamanho="pequeno"
          rodape={
            <>
              <Botao variante="fantasma" disabled={ocupado} onClick={() => setConfirmando(false)}>
                Voltar
              </Botao>
              <Botao variante="perigo" pendente={ocupado} onClick={() => void confirmarBloqueio()}>
                Bloquear
              </Botao>
            </>
          }
        >
          <p className="lead">
            Ao bloquear a Conta <strong>{nome}</strong>, os usuários dela saem do painel na hora e
            os envios ficam parados na fila até você desbloquear.
          </p>
        </Modal>
      ) : null}
    </>
  );
}
