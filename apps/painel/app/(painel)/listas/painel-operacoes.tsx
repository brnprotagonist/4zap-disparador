'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Aviso,
  Avatar,
  Botao,
  CabecalhoPagina,
  LinhaLista,
  ListaLinhas,
  Vazio,
} from '@/components/ui';
import {
  caminhoDisparo,
  rotuloBloqueados,
  rotuloEmpresas,
  rotuloProntas,
} from '@/lib/listas/operacoes';
import { pedirJson } from '@/lib/painel/pedir-json';
import { ModalBuscaEmpresas } from '../empresas/modal-busca';
import estilos from './listas.module.css';
import { ModalBloqueados } from './modal-bloqueados';
import { ModalDetalheLista } from './modal-detalhe-lista';
import { ModalImportarPlanilha } from './modal-importar-planilha';
import { ModalNovaOperacao } from './modal-nova-operacao';
import type { ListaResumoUi, NaoAceitouUi } from './tipos';

const ERRO_HTTP = (status: number) => `HTTP ${status}`;

interface PainelOperacoesProps {
  podeBuscar: boolean;
  abrirBuscaInicial: boolean;
}

export default function PainelOperacoes({ podeBuscar, abrirBuscaInicial }: PainelOperacoesProps) {
  const router = useRouter();
  const [listas, setListas] = useState<ListaResumoUi[]>([]);
  const [carregandoListas, setCarregandoListas] = useState(true);
  const [erroListas, setErroListas] = useState('');

  const [naoAceitou, setNaoAceitou] = useState<NaoAceitouUi[]>([]);
  const [carregandoNaoAceitou, setCarregandoNaoAceitou] = useState(true);
  const [erroBloqueados, setErroBloqueados] = useState('');

  const [modalImportar, setModalImportar] = useState(false);
  const [modalNova, setModalNova] = useState(false);
  const [modalBloqueados, setModalBloqueados] = useState(false);
  const [listaDetalhe, setListaDetalhe] = useState<ListaResumoUi | null>(null);
  const [buscaAberta, setBuscaAberta] = useState(abrirBuscaInicial && podeBuscar);

  const [toast, setToast] = useState('');
  const timerToast = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const mostrarToast = useCallback((texto: string) => {
    setToast(texto);
    if (timerToast.current) clearTimeout(timerToast.current);
    timerToast.current = setTimeout(() => setToast(''), 5000);
  }, []);

  const carregarListas = useCallback(async () => {
    try {
      const dados = await pedirJson('/api/listas', undefined, { erroPadrao: ERRO_HTTP });
      setListas(Array.isArray(dados.listas) ? (dados.listas as ListaResumoUi[]) : []);
      setErroListas('');
    } catch (falha) {
      setErroListas(falha instanceof Error ? falha.message : 'Não foi possível listar as listas.');
    } finally {
      setCarregandoListas(false);
    }
  }, []);

  const carregarNaoAceitou = useCallback(async () => {
    setCarregandoNaoAceitou(true);
    try {
      const dados = await pedirJson('/api/listas/nao-aceitou', undefined, {
        erroPadrao: ERRO_HTTP,
      });
      setNaoAceitou(Array.isArray(dados.naoAceitou) ? (dados.naoAceitou as NaoAceitouUi[]) : []);
      setErroBloqueados('');
    } catch (falha) {
      setErroBloqueados(
        falha instanceof Error ? falha.message : 'Não foi possível listar "não aceitou contato".',
      );
    } finally {
      setCarregandoNaoAceitou(false);
    }
  }, []);

  useEffect(() => {
    void carregarListas();
    void carregarNaoAceitou();
    return () => {
      if (timerToast.current) clearTimeout(timerToast.current);
    };
  }, [carregarListas, carregarNaoAceitou]);

  useEffect(() => {
    if (abrirBuscaInicial && podeBuscar) setBuscaAberta(true);
  }, [abrirBuscaInicial, podeBuscar]);

  function removerParametroBusca() {
    const endereco = new URL(window.location.href);
    if (!endereco.searchParams.has('buscar')) return;
    endereco.searchParams.delete('buscar');
    router.replace(`${endereco.pathname}${endereco.search}${endereco.hash}`, { scroll: false });
  }

  function fecharBusca() {
    setBuscaAberta(false);
    removerParametroBusca();
  }

  function salvarBusca(lista: { id: string; nome: string; quantidade: number }) {
    setBuscaAberta(false);
    removerParametroBusca();
    void carregarListas();
    mostrarToast(`Lista "${lista.nome}" salva.`);
  }

  function concluirImportacao(resultado: { nomeLista: string; quantidadeImportada: number }) {
    setModalImportar(false);
    mostrarToast(
      `Lista "${resultado.nomeLista}" importada com ${rotuloEmpresas(resultado.quantidadeImportada)}.`,
    );
    void carregarListas();
  }

  function concluirListaLimpa(mensagem: string) {
    setListaDetalhe(null);
    mostrarToast(mensagem);
    void carregarListas();
  }

  function criarOperacao(listaId: string) {
    setModalNova(false);
    router.push(caminhoDisparo(listaId));
  }

  function tentarCarregarListas() {
    setCarregandoListas(true);
    void carregarListas();
  }

  return (
    <div className="ui-page" data-page="operacoes">
      <CabecalhoPagina
        titulo="Operações"
        acoes={
          <>
            <Botao icone="importar" onClick={() => setModalImportar(true)}>
              Importar planilha
            </Botao>
            {podeBuscar ? (
              <Botao icone="buscar" onClick={() => setBuscaAberta(true)}>
                Buscar empresas
              </Botao>
            ) : null}
            <Botao variante="primario" icone="mais" onClick={() => setModalNova(true)}>
              Nova operação
            </Botao>
          </>
        }
      />

      {carregandoListas ? (
        <div aria-busy="true" aria-label="Carregando operações">
          <p>Carregando operações…</p>
        </div>
      ) : erroListas ? (
        <Vazio
          tom="erro"
          icone="alerta"
          titulo="Não foi possível carregar as operações"
          descricao={
            <span role="alert" className="ui-field-error">
              {erroListas}
            </span>
          }
          acoes={<Botao onClick={tentarCarregarListas}>Tentar de novo</Botao>}
        />
      ) : listas.length === 0 ? (
        <Vazio
          titulo="Minhas listas"
          icone="pessoas"
          descricao="Nenhuma lista ainda. Importe uma planilha CSV, busque empresas ou crie uma nova operação."
          acoes={
            <>
              <Botao icone="importar" onClick={() => setModalImportar(true)}>
                Importar planilha
              </Botao>
              {podeBuscar ? (
                <Botao icone="buscar" onClick={() => setBuscaAberta(true)}>
                  Buscar empresas
                </Botao>
              ) : null}
              <Botao variante="primario" icone="mais" onClick={() => setModalNova(true)}>
                Nova operação
              </Botao>
            </>
          }
        />
      ) : (
        <section aria-label="Minhas listas">
          <ListaLinhas>
            {listas.map((lista) => (
              <LinhaLista key={lista.id} className={estilos.linhaOperacao ?? ''}>
                <Avatar nome={lista.nome} />
                <span className={`ui-list-main ${estilos.principal}`}>
                  <span className="ui-list-title">{lista.nome}</span>
                  <span className="ui-list-description">
                    {rotuloEmpresas(lista.quantidadeEmpresas)}
                  </span>
                </span>
                <button
                  type="button"
                  className="link-button"
                  aria-label={`${rotuloProntas(lista.prontas)} em ${lista.nome}, ver quem ficou de fora`}
                  onClick={() => setListaDetalhe(lista)}
                >
                  {rotuloProntas(lista.prontas)}
                </button>
                <Botao
                  variante="suave"
                  tamanho="pequeno"
                  aria-label={`Disparar ${lista.nome}`}
                  disabled={lista.prontas === 0}
                  onClick={() => router.push(caminhoDisparo(lista.id))}
                >
                  Disparar
                </Botao>
              </LinhaLista>
            ))}
          </ListaLinhas>
        </section>
      )}

      <div className={estilos.rodape}>
        {!carregandoNaoAceitou && !erroBloqueados ? (
          <Botao variante="fantasma" icone="cadeado" onClick={() => setModalBloqueados(true)}>
            {rotuloBloqueados(naoAceitou.length)}
          </Botao>
        ) : null}
        {erroBloqueados ? (
          <div className={estilos.erro}>
            <p className="ui-field-error" role="alert">
              {erroBloqueados}
            </p>
            <Botao variante="fantasma" tamanho="pequeno" onClick={() => void carregarNaoAceitou()}>
              Tentar carregar bloqueados de novo
            </Botao>
          </div>
        ) : null}
      </div>

      {modalImportar ? (
        <ModalImportarPlanilha
          aoFechar={() => setModalImportar(false)}
          aoConcluir={concluirImportacao}
        />
      ) : null}

      {modalNova ? (
        <ModalNovaOperacao
          listas={listas}
          aoFechar={() => setModalNova(false)}
          aoCriar={criarOperacao}
        />
      ) : null}

      {listaDetalhe ? (
        <ModalDetalheLista
          key={listaDetalhe.id}
          lista={listaDetalhe}
          aoFechar={() => setListaDetalhe(null)}
          aoSalvar={concluirListaLimpa}
        />
      ) : null}

      {modalBloqueados ? (
        <ModalBloqueados
          linhas={naoAceitou}
          carregando={carregandoNaoAceitou}
          erroCarregar={erroBloqueados}
          aoFechar={() => setModalBloqueados(false)}
          aoRecarregar={() => void carregarNaoAceitou()}
          aoAtualizar={carregarNaoAceitou}
        />
      ) : null}

      {podeBuscar ? (
        <ModalBuscaEmpresas aberto={buscaAberta} aoFechar={fecharBusca} aoSalvar={salvarBusca} />
      ) : null}

      <Aviso texto={toast.length > 0 ? toast : null} />
    </div>
  );
}
