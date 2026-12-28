'use client';

import { useState, type FormEvent } from 'react';
import { Botao, Campo, Modal } from '@/components/ui';
import { pedirJson } from '@/lib/painel/pedir-json';
import { mascararTelefone } from '@/lib/telefone';
import estilos from './listas.module.css';
import type { NaoAceitouUi } from './tipos';

interface ModalBloqueadosProps {
  linhas: NaoAceitouUi[];
  carregando: boolean;
  erroCarregar: string;
  aoFechar: () => void;
  aoRecarregar: () => void;
  aoAtualizar: () => Promise<void>;
}

export function ModalBloqueados({
  linhas,
  carregando,
  erroCarregar,
  aoFechar,
  aoRecarregar,
  aoAtualizar,
}: ModalBloqueadosProps) {
  const [telefone, setTelefone] = useState('');
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState('');
  const [erro, setErro] = useState('');

  async function adicionar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando || telefone.trim().length === 0) return;
    setEnviando(true);
    setErro('');
    setMensagem('');
    try {
      await pedirJson(
        '/api/listas/nao-aceitou',
        { telefone, motivo },
        { erroPadrao: (status) => `HTTP ${status}` },
      );
      setMensagem('Telefone adicionado a "não aceitou contato". Nenhuma mensagem foi enviada.');
      setTelefone('');
      setMotivo('');
      await aoAtualizar();
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : 'Não foi possível adicionar a "não aceitou contato".',
      );
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Bloqueados"
      icone="cadeado"
      tom="info"
      tamanho="medio"
      aoEnviar={adicionar}
      rodape={
        <>
          <Botao variante="fantasma" onClick={aoFechar} disabled={enviando}>
            Cancelar
          </Botao>
          <Botao
            type="submit"
            variante="primario"
            pendente={enviando}
            disabled={enviando || telefone.trim().length === 0}
          >
            Adicionar a não aceitou contato
          </Botao>
        </>
      }
    >
      <div className="modal-section">
        <p className="lead">
          Quem está aqui nunca mais entra numa campanha e nunca mais recebe mensagem. A entrada é
          silenciosa: nenhuma mensagem é enviada para a pessoa.
        </p>

        <div className={estilos.bloco}>
          <h3 className={estilos.tituloSecao}>Não aceitou contato</h3>
          {carregando && linhas.length === 0 ? <p>Carregando bloqueados…</p> : null}
          {erroCarregar ? (
            <div className={estilos.erro}>
              <p className="ui-field-error" role="alert">
                {erroCarregar}
              </p>
              <Botao variante="fantasma" tamanho="pequeno" onClick={aoRecarregar}>
                Tentar de novo
              </Botao>
            </div>
          ) : null}
          {linhas.length > 0 ? (
            <div>
              {linhas.map((linha) => (
                <div className={`linha ${estilos.infoLinha ?? ''}`} key={linha.id}>
                  <span>{mascararTelefone(linha.telefoneE164)}</span>
                  <strong>{linha.motivo || '—'}</strong>
                </div>
              ))}
            </div>
          ) : !carregando && !erroCarregar ? (
            <p>Ninguém em &quot;não aceitou contato&quot; ainda.</p>
          ) : null}
        </div>

        <div className={estilos.formBloqueado}>
          <Campo rotulo="Celular em não aceitou contato" htmlFor="celular-nao-aceitou">
            <input
              id="celular-nao-aceitou"
              className="ui-input"
              value={telefone}
              onChange={(evento) => setTelefone(evento.target.value)}
              placeholder="(11) 98765-4321"
            />
          </Campo>
          <Campo rotulo="Motivo" htmlFor="motivo-nao-aceitou">
            <input
              id="motivo-nao-aceitou"
              className="ui-input"
              value={motivo}
              onChange={(evento) => setMotivo(evento.target.value)}
              placeholder="Ex.: respondeu sair"
            />
          </Campo>
        </div>

        {mensagem ? (
          <p className="ui-field-hint" role="status">
            {mensagem}
          </p>
        ) : null}
        {erro ? (
          <p className="ui-field-error" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
