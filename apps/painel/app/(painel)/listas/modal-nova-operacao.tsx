'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Botao, Campo, Modal, Segmentado } from '@/components/ui';
import { analisarCsv } from '@/lib/listas/csv';
import {
  podeCriarOperacao,
  resumoPlanilha,
  resumoUniao,
  rotuloEmpresas,
  rotuloProntas,
} from '@/lib/listas/operacoes';
import { pedirJson } from '@/lib/painel/pedir-json';
import { EntradaCsv } from './entrada-csv';
import estilos from './listas.module.css';
import type { ListaResumoUi } from './tipos';

const ERRO_HTTP = (status: number) => `HTTP ${status}`;

type ModoContatos = 'planilha' | 'salvos';

const OPCOES_MODO = [
  { valor: 'planilha', rotulo: 'Planilha' },
  { valor: 'salvos', rotulo: 'Salvos' },
] as const;

interface ModalNovaOperacaoProps {
  listas: ListaResumoUi[];
  aoFechar: () => void;
  aoCriar: (listaId: string) => void;
}

export function ModalNovaOperacao({ listas, aoFechar, aoCriar }: ModalNovaOperacaoProps) {
  const [nome, setNome] = useState('');
  const [modo, setModo] = useState<ModoContatos>('planilha');
  const [texto, setTexto] = useState('');
  const [selecionadas, setSelecionadas] = useState<string[]>([]);
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState('');

  const analise = useMemo(() => {
    if (texto.trim().length === 0) return undefined;
    try {
      return analisarCsv(texto);
    } catch {
      return undefined;
    }
  }, [texto]);

  const resumoDaPlanilha = analise
    ? resumoPlanilha(analise.aceitas.length, analise.recusadas.length)
    : undefined;
  const resumoDosSalvos = resumoUniao(listas, selecionadas);
  const quantidadeEmpresas =
    modo === 'planilha' ? (analise?.aceitas.length ?? 0) : resumoDosSalvos.totalEmpresas;
  const podeCriar = podeCriarOperacao(nome, quantidadeEmpresas) && !criando;

  function alternarLista(id: string, marcada: boolean) {
    setSelecionadas((atuais) =>
      marcada ? [...new Set([...atuais, id])] : atuais.filter((atual) => atual !== id),
    );
    setErro('');
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!podeCriar) return;
    setCriando(true);
    setErro('');
    try {
      if (modo === 'planilha') {
        const dados = await pedirJson(
          '/api/listas/importar',
          {
            nomeLista: nome.trim(),
            textoCsv: texto,
          },
          { erroPadrao: ERRO_HTTP },
        );
        const listaId = typeof dados.listaId === 'string' ? dados.listaId : '';
        if (listaId.length === 0) throw new Error('Não foi possível criar a operação.');
        setCriando(false);
        aoCriar(listaId);
      } else {
        const dados = await pedirJson(
          '/api/listas/uniao',
          {
            nome: nome.trim(),
            listaIds: selecionadas,
          },
          { erroPadrao: ERRO_HTTP },
        );
        const lista = dados.lista as { id?: unknown } | undefined;
        const listaId = typeof lista?.id === 'string' ? lista.id : '';
        if (listaId.length === 0) throw new Error('Não foi possível criar a operação.');
        setCriando(false);
        aoCriar(listaId);
      }
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível criar a operação.');
      setCriando(false);
    }
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Nova operação"
      icone="enviar"
      tom="marca"
      tamanho="medio"
      aoEnviar={enviar}
      rodape={
        <>
          <Botao variante="fantasma" onClick={aoFechar} disabled={criando}>
            Cancelar
          </Botao>
          <Botao
            type="submit"
            variante="primario"
            icone="enviar"
            pendente={criando}
            disabled={!podeCriar}
          >
            Criar e disparar
          </Botao>
        </>
      }
    >
      <div className="modal-section">
        <Campo rotulo="Nome da operação" htmlFor="nova-operacao-nome">
          <input
            id="nova-operacao-nome"
            className="ui-input"
            value={nome}
            onChange={(evento) => {
              setNome(evento.target.value);
              setErro('');
            }}
            placeholder="Padarias de Santos"
          />
        </Campo>

        <div className="ui-field">
          <span className="ui-field-label">Contatos</span>
          <Segmentado
            rotulo="De onde vêm os contatos"
            opcoes={OPCOES_MODO}
            valor={modo}
            aoEscolher={(valor) => {
              setModo(valor);
              setErro('');
            }}
            preencher
          />
        </div>

        {modo === 'planilha' ? (
          <>
            <EntradaCsv
              idArquivo="nova-operacao-arquivo-csv"
              idTexto="nova-operacao-texto-csv"
              texto={texto}
              aoMudarTexto={(valor) => {
                setTexto(valor);
                setErro('');
              }}
            />
            {resumoDaPlanilha ? (
              <div className="dialog-amount">
                <span>{resumoDaPlanilha.observacao}</span>
                <strong>{resumoDaPlanilha.rotuloTotal}</strong>
              </div>
            ) : null}
          </>
        ) : (
          <>
            {listas.length === 0 ? (
              <p className="ui-field-hint">Nenhuma lista salva ainda.</p>
            ) : (
              <div className={estilos.checkLista}>
                {listas.map((lista) => (
                  <label key={lista.id} className={`check-line ${estilos.checkLinha}`}>
                    <input
                      type="checkbox"
                      checked={selecionadas.includes(lista.id)}
                      onChange={(evento) => alternarLista(lista.id, evento.target.checked)}
                    />
                    <span className={estilos.checkNome}>{lista.nome}</span>
                    <span className={estilos.checkContagem}>
                      {rotuloEmpresas(lista.quantidadeEmpresas)} · {rotuloProntas(lista.prontas)}
                    </span>
                  </label>
                ))}
              </div>
            )}
            {resumoDosSalvos.totalEmpresas > 0 ? (
              <div className="dialog-amount">
                <span>{resumoDosSalvos.observacao}</span>
                <strong>{resumoDosSalvos.rotuloTotal}</strong>
              </div>
            ) : null}
          </>
        )}

        {erro ? (
          <p className="ui-field-error" role="alert">
            {erro}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
