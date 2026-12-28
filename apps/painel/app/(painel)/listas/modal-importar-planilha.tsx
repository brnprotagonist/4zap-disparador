'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Botao, Campo, Modal } from '@/components/ui';
import { analisarCsv } from '@/lib/listas/csv';
import { podeCriarOperacao, resumoPlanilha } from '@/lib/listas/operacoes';
import { pedirJson } from '@/lib/painel/pedir-json';
import { AJUDA_COLUNAS_CSV, EntradaCsv } from './entrada-csv';
import { PreviaCsv } from './previa-csv';

const ERRO_HTTP = (status: number) => `HTTP ${status}`;

interface ModalImportarPlanilhaProps {
  aoFechar: () => void;
  aoConcluir: (resultado: { nomeLista: string; quantidadeImportada: number }) => void;
}

export function ModalImportarPlanilha({ aoFechar, aoConcluir }: ModalImportarPlanilhaProps) {
  const [texto, setTexto] = useState('');
  const [nome, setNome] = useState('');
  const [importando, setImportando] = useState(false);
  const [erro, setErro] = useState('');

  const analise = useMemo(() => {
    if (texto.trim().length === 0) return undefined;
    try {
      return analisarCsv(texto);
    } catch {
      return undefined;
    }
  }, [texto]);

  const aceitas = analise?.aceitas.length ?? 0;
  const podeImportar = podeCriarOperacao(nome, aceitas) && !importando;
  const resumo = analise
    ? resumoPlanilha(analise.aceitas.length, analise.recusadas.length)
    : undefined;

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!podeImportar || !analise) return;
    setImportando(true);
    setErro('');
    try {
      const dados = await pedirJson(
        '/api/listas/importar',
        {
          nomeLista: nome.trim(),
          textoCsv: texto,
        },
        { erroPadrao: ERRO_HTTP },
      );
      const nomeLista = typeof dados.nomeLista === 'string' ? dados.nomeLista : nome.trim();
      const quantidadeImportada =
        typeof dados.quantidadeImportada === 'number'
          ? dados.quantidadeImportada
          : analise.aceitas.length;
      setImportando(false);
      aoConcluir({ nomeLista, quantidadeImportada });
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível importar a planilha.');
      setImportando(false);
    }
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo="Importar planilha"
      icone="importar"
      tom="marca"
      tamanho="grande"
      aoEnviar={enviar}
      rodape={
        <>
          <Botao variante="fantasma" onClick={aoFechar} disabled={importando}>
            Cancelar
          </Botao>
          <Botao
            type="submit"
            variante="primario"
            icone="importar"
            pendente={importando}
            disabled={!podeImportar}
          >
            Importar
          </Botao>
        </>
      }
    >
      <div className="modal-section">
        <EntradaCsv
          idArquivo="importar-arquivo-csv"
          idTexto="importar-texto-csv"
          texto={texto}
          aoMudarTexto={(valor) => {
            setTexto(valor);
            setErro('');
          }}
          dica={AJUDA_COLUNAS_CSV}
        />

        <Campo rotulo="Nome da lista" htmlFor="importar-nome-lista">
          <input
            id="importar-nome-lista"
            className="ui-input"
            value={nome}
            onChange={(evento) => setNome(evento.target.value)}
            placeholder="Ex.: Padarias SP outubro"
          />
        </Campo>

        {analise && resumo ? (
          <div className="dialog-amount">
            <span>{resumo.observacao}</span>
            <strong>{resumo.rotuloTotal}</strong>
          </div>
        ) : null}

        {erro ? (
          <p className="ui-field-error" role="alert">
            {erro}
          </p>
        ) : null}

        {analise ? <PreviaCsv analise={analise} /> : null}
      </div>
    </Modal>
  );
}
