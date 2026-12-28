'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  Avatar,
  Botao,
  Campo,
  Etiqueta,
  LinhaLista,
  ListaLinhas,
  Modal,
  Vazio,
} from '@/components/ui';
import {
  formatarQuantidadeEmpresas,
  formatarUsoCnpja,
  ROTULOS_SITUACAO,
  SITUACOES_DISPONIVEIS,
} from '@/lib/empresas/respostas';
import { mascararTelefone } from '@/lib/telefone';
import estilos from './empresas.module.css';
import { useBuscaEmpresas } from './use-busca-empresas';

type EtapaBusca = 'frase' | 'conferir' | 'resultados';

interface ModalBuscaEmpresasProps {
  aberto: boolean;
  aoFechar: () => void;
  aoSalvar: (lista: { id: string; nome: string; quantidade: number }) => void;
}

export function ModalBuscaEmpresas({ aberto, aoFechar, aoSalvar }: ModalBuscaEmpresasProps) {
  const [etapa, setEtapa] = useState<EtapaBusca>('frase');
  const busca = useBuscaEmpresas(aberto);

  useEffect(() => {
    if (aberto) setEtapa('frase');
  }, [aberto]);

  async function enviarFrase() {
    if (await busca.converterFrase()) setEtapa('conferir');
  }

  async function buscarEmpresas() {
    if (await busca.buscar()) setEtapa('resultados');
  }

  async function salvarLista() {
    if (busca.salvando) return;
    const lista = await busca.salvar();
    if (lista) aoSalvar(lista);
  }

  function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (etapa === 'frase') {
      void enviarFrase();
    } else if (etapa === 'conferir') {
      void buscarEmpresas();
    } else {
      void salvarLista();
    }
  }

  const rodape =
    etapa === 'frase' ? (
      <>
        <Botao variante="fantasma" onClick={aoFechar} disabled={busca.convertendo}>
          Cancelar
        </Botao>
        <Botao type="submit" variante="primario" pendente={busca.convertendo}>
          Converter frase em filtros
        </Botao>
      </>
    ) : etapa === 'conferir' ? (
      <>
        <Botao variante="fantasma" onClick={() => setEtapa('frase')} disabled={busca.buscando}>
          Voltar
        </Botao>
        <Botao type="submit" variante="primario" pendente={busca.buscando}>
          Buscar empresas
        </Botao>
      </>
    ) : (
      <>
        <Botao
          variante="fantasma"
          onClick={() => {
            busca.limparCursor();
            setEtapa('conferir');
          }}
          disabled={busca.salvando}
        >
          Voltar
        </Botao>
        <Botao
          type="submit"
          variante="primario"
          pendente={busca.salvando}
          disabled={busca.resultados.length === 0}
        >
          Salvar na operação
        </Botao>
      </>
    );

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      titulo="Buscar empresas"
      icone="buscar"
      tom="marca"
      tamanho="grande"
      aoEnviar={aoEnviar}
      rodape={rodape}
    >
      <p className="ui-field-hint" aria-label="Uso do CNPJá">
        {formatarUsoCnpja(busca.uso)}
      </p>

      {etapa === 'frase' ? (
        <div className="modal-section">
          <Campo
            rotulo="Ramo e cidade"
            htmlFor="busca-frase"
            dica="Descreva o público numa frase"
            erro={busca.erroFrase || undefined}
          >
            <input
              id="busca-frase"
              className="ui-input"
              value={busca.frase}
              onChange={(evento) => busca.setFrase(evento.target.value)}
              placeholder="Padarias em Campinas"
            />
          </Campo>
          {busca.erro ? (
            <p className="ui-field-error" role="alert">
              {busca.erro}
            </p>
          ) : null}
        </div>
      ) : null}

      {etapa === 'conferir' ? (
        <div className="modal-section">
          <h3>Confira antes de buscar</h3>
          {busca.erro ? (
            <p className="ui-field-error" role="alert">
              {busca.erro}
            </p>
          ) : null}
          {busca.mensagem ? (
            <p className="ui-field-hint" role="status">
              {busca.mensagem}
            </p>
          ) : null}

          <Campo rotulo="Atividades (CNAE, um por linha)" htmlFor="filtro-cnaes">
            <textarea
              id="filtro-cnaes"
              className="ui-textarea"
              rows={4}
              value={busca.cnaesTexto}
              onChange={(evento) => busca.setCnaesTexto(evento.target.value)}
            />
          </Campo>

          <Campo rotulo="Cidades (uma por linha, nome;UF)" htmlFor="filtro-cidades">
            <textarea
              id="filtro-cidades"
              className="ui-textarea"
              rows={3}
              value={busca.cidadesTexto}
              onChange={(evento) => busca.setCidadesTexto(evento.target.value)}
            />
          </Campo>

          <details className={estilos.maisFiltros}>
            <summary>Mais filtros</summary>
            <div className="form-grid">
              <Campo rotulo="UFs (separadas por vírgula)" htmlFor="filtro-ufs">
                <input
                  id="filtro-ufs"
                  className="ui-input"
                  value={busca.ufsTexto}
                  onChange={(evento) => busca.setUfsTexto(evento.target.value)}
                />
              </Campo>

              <Campo rotulo="Quantidade máxima" htmlFor="filtro-limite">
                <input
                  id="filtro-limite"
                  className="ui-input"
                  type="number"
                  min={1}
                  max={250}
                  value={busca.limite}
                  onChange={(evento) => busca.setLimite(Number(evento.target.value))}
                />
              </Campo>

              <div className="ui-field">
                <span className="ui-field-label">Situação</span>
                <div>
                  {SITUACOES_DISPONIVEIS.map((situacao) => (
                    <label key={situacao} className="check-line">
                      <input
                        type="checkbox"
                        checked={busca.situacoes.includes(situacao)}
                        onChange={(evento) =>
                          busca.alternarSituacao(situacao, evento.target.checked)
                        }
                      />
                      <span>{ROTULOS_SITUACAO[situacao] ?? situacao}</span>
                    </label>
                  ))}
                </div>
              </div>

              <label className="check-line">
                <input
                  type="checkbox"
                  checked={busca.somenteCelular}
                  onChange={(evento) => busca.setSomenteCelular(evento.target.checked)}
                />
                <span>Só empresas com celular</span>
              </label>
            </div>
          </details>
        </div>
      ) : null}

      {etapa === 'resultados' ? (
        <div className="modal-section">
          <h3>
            Resultados ({busca.resultados.length} de {busca.total})
          </h3>
          {busca.erro ? (
            <p className="ui-field-error" role="alert">
              {busca.erro}
            </p>
          ) : null}

          <div className="dialog-amount">
            <span>{busca.resumoFiltro || 'Filtros selecionados'}</span>
            <strong>{formatarQuantidadeEmpresas(busca.total)}</strong>
          </div>

          {busca.mensagem ? (
            <p className="ui-field-hint" role="status">
              {busca.mensagem}
            </p>
          ) : null}

          {busca.resultados.length > 0 ? (
            <div className={estilos.listaResultados}>
              <ListaLinhas>
                {busca.resultados.map((empresa) => {
                  const descricao = [
                    `${empresa.cidade}/${empresa.uf}`,
                    `Celular: ${empresa.celular ? mascararTelefone(empresa.celular) : '—'}`,
                    ROTULOS_SITUACAO[empresa.situacao] ?? empresa.situacao,
                    `MEI: ${empresa.ehMei === null ? 'não checado' : empresa.ehMei ? 'sim' : 'não'}`,
                    `${empresa.atividadeCodigo} — ${empresa.atividadeDescricao}`,
                  ].join(' · ');
                  return (
                    <LinhaLista key={empresa.cnpj}>
                      <Avatar nome={empresa.razaoSocial} tamanho="pequeno" />
                      <div className="ui-list-main">
                        <div className="ui-list-title">{empresa.razaoSocial}</div>
                        <span className="ui-list-description" title={descricao}>
                          {descricao}
                        </span>
                      </div>
                      <Etiqueta tom={empresa.celular ? 'sucesso' : 'neutro'}>
                        {empresa.celular ? 'com celular' : 'sem celular'}
                      </Etiqueta>
                    </LinhaLista>
                  );
                })}
              </ListaLinhas>
            </div>
          ) : (
            <Vazio
              titulo="Nenhuma empresa encontrada"
              icone="buscar"
              descricao="Volte e ajuste os filtros para buscar de novo."
            />
          )}

          {busca.nextCursor !== undefined ? (
            <div>
              <Botao
                variante="suave"
                onClick={() => void busca.carregarMais()}
                pendente={busca.carregandoMais}
                disabled={busca.buscando || busca.salvando}
              >
                Carregar mais 50
              </Botao>
              <p className="ui-field-hint">
                Cada empresa carregada conta no plano grátis de 1.000 por mês.
              </p>
            </div>
          ) : null}

          <Campo rotulo="Nome da lista" htmlFor="nome-lista" erro={busca.erroLista || undefined}>
            <input
              id="nome-lista"
              className="ui-input"
              value={busca.nomeLista}
              onChange={(evento) => busca.setNomeLista(evento.target.value)}
              placeholder="Ex.: Padarias SP outubro"
            />
          </Campo>
        </div>
      ) : null}
    </Modal>
  );
}
