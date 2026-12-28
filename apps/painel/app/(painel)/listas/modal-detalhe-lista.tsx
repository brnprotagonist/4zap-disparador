'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Botao, Campo, Modal } from '@/components/ui';
import { rotuloProntas } from '@/lib/listas/operacoes';
import { pedirJson } from '@/lib/painel/pedir-json';
import { plural } from '@/lib/painel/plural';
import { mascararTelefone } from '@/lib/telefone';
import estilos from './listas.module.css';
import type { ListaResumoUi, PreviaLimpaUi } from './tipos';

const ERRO_HTTP = (status: number) => `HTTP ${status}`;

interface ModalDetalheListaProps {
  lista: ListaResumoUi;
  aoFechar: () => void;
  aoSalvar: (mensagem: string) => void;
}

export function ModalDetalheLista({ lista, aoFechar, aoSalvar }: ModalDetalheListaProps) {
  const [previa, setPrevia] = useState<PreviaLimpaUi | undefined>(undefined);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [nomeLimpa, setNomeLimpa] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erroSalvar, setErroSalvar] = useState('');
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    setErro('');
    void (async () => {
      try {
        const dados = await pedirJson(
          '/api/listas/lista-limpa',
          { listaId: lista.id },
          { erroPadrao: ERRO_HTTP },
        );
        if (!ativo) return;
        setPrevia(dados as unknown as PreviaLimpaUi);
      } catch (falha) {
        if (!ativo) return;
        setErro(falha instanceof Error ? falha.message : 'Não foi possível montar a lista limpa.');
      } finally {
        if (ativo) setCarregando(false);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [lista.id, tentativa]);

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!previa || salvando) return;
    const nome = nomeLimpa.trim();
    if (nome.length === 0) return;
    setSalvando(true);
    setErroSalvar('');
    try {
      const dados = await pedirJson(
        '/api/listas/salvar-lista-limpa',
        {
          listaId: previa.listaId,
          nomeLista: nome,
        },
        { erroPadrao: ERRO_HTTP },
      );
      const nomeSalvo = typeof dados.nomeLista === 'string' ? dados.nomeLista : nome;
      setSalvando(false);
      aoSalvar(`Lista limpa "${nomeSalvo}" salva.`);
    } catch (falha) {
      setErroSalvar(
        falha instanceof Error ? falha.message : 'Não foi possível salvar a lista limpa.',
      );
      setSalvando(false);
    }
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      titulo={`${lista.prontas} de ${rotuloProntas(lista.quantidadeEmpresas)}`}
      icone="pessoas"
      tom="marca"
      tamanho="grande"
      aoEnviar={salvar}
      rodape={
        <>
          <Botao variante="fantasma" onClick={aoFechar} disabled={salvando}>
            Cancelar
          </Botao>
          <Botao
            type="submit"
            variante="primario"
            pendente={salvando}
            disabled={salvando || !previa || nomeLimpa.trim().length === 0}
          >
            Salvar só as prontas
          </Botao>
        </>
      }
    >
      {carregando ? <p>Carregando lista limpa…</p> : null}

      {erro ? (
        <div className={estilos.erro}>
          <p className="ui-field-error" role="alert">
            {erro}
          </p>
          <Botao variante="fantasma" tamanho="pequeno" onClick={() => setTentativa((n) => n + 1)}>
            Tentar de novo
          </Botao>
        </div>
      ) : null}

      {previa ? (
        <div className="modal-section">
          <div className={estilos.bloco}>
            <h3 className={estilos.tituloSecao}>Lista limpa</h3>
            <p>
              {plural(previa.limpas.length, 'empresa', 'empresas')} na lista limpa de{' '}
              {previa.totalNaLista}.
            </p>
            <div>
              <div className={`linha ${estilos.infoLinha ?? ''}`}>
                <span>Total na lista</span>
                <strong>{previa.totalNaLista}</strong>
              </div>
              <h3 className={estilos.tituloSecao}>Removidas por regra</h3>
              {previa.removidasPorRegra.map((remocao) => (
                <div className={`linha ${estilos.infoLinha ?? ''}`} key={remocao.regra}>
                  <span>{remocao.rotulo}</span>
                  <strong>{remocao.quantidade}</strong>
                </div>
              ))}
              <div className={`linha ${estilos.infoLinha ?? ''}`}>
                <span>Prontas</span>
                <strong>{previa.limpas.length}</strong>
              </div>
            </div>
            {previa.meiNaoChecado > 0 ? (
              <p>
                {plural(previa.meiNaoChecado, 'empresa', 'empresas')} da lista limpa sem MEI
                checado: a origem não trouxe natureza jurídica nem SIMEI. Elas seguem na lista.
              </p>
            ) : null}
          </div>

          {previa.limpas.length > 0 ? (
            <div className={estilos.bloco}>
              <h3 className={estilos.tituloSecao}>Empresas prontas</h3>
              <div className={estilos.tabelaWrap}>
                <table className={estilos.tabela}>
                  <thead>
                    <tr>
                      <th>Razão social</th>
                      <th>CNPJ</th>
                      <th>Celular</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previa.limpas.slice(0, 10).map((empresa) => (
                      <tr key={empresa.cnpj}>
                        <td>{empresa.razaoSocial}</td>
                        <td>{empresa.cnpj}</td>
                        <td>{empresa.celular ? mascararTelefone(empresa.celular) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <Campo rotulo="Nome da lista limpa" htmlFor="nome-lista-limpa">
            <input
              id="nome-lista-limpa"
              className="ui-input"
              value={nomeLimpa}
              onChange={(evento) => {
                setNomeLimpa(evento.target.value);
                setErroSalvar('');
              }}
              placeholder="Ex.: Padarias SP outubro (limpa)"
            />
          </Campo>

          {erroSalvar ? (
            <p className="ui-field-error" role="alert">
              {erroSalvar}
            </p>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
