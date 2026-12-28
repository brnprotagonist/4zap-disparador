'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Aviso,
  Avatar,
  Botao,
  CabecalhoPagina,
  Etiqueta,
  ListaLinhas,
  Progresso,
  Vazio,
} from '@/components/ui';
import {
  APARENCIA_STATUS_DISPARO,
  descricaoDoDisparo,
  textoConfirmacaoRetomada,
} from '@/lib/campanhas/tela';
import type { CampanhaGuardada, OpcaoLista, OpcaoModelo, UsoKapsoMes } from '@/lib/campanhas/tipos';
import type { ResumoAquecimento } from '@/lib/aquecimento/trajetoria';
import estilos from './campanhas.module.css';
import { ModalConfirmacao } from './modal-confirmacao';
import { ModalDetalheDisparo } from './modal-detalhe-disparo';
import { ModalNovoDisparo } from './modal-novo-disparo';
import { ModalSucessoDisparo } from './modal-sucesso-disparo';
import { pedirJson } from './pedir-json';
import type {
  AquecimentoCarregado,
  DadosCampanhas,
  ListaComProntas,
  ResultadoDisparo,
} from './tipos-ui';

interface PainelCampanhasProps {
  abrirNovoInicial: boolean;
  listaInicial?: string | null;
}

const INTERVALO_ATUALIZACAO_MS = 30_000;

const DESCRICAO_DISPAROS =
  'Escolha a operação, a mensagem, os balões e a quantidade (até 250 empresas por rodada). O ritmo divide a rodada em dias, de segunda a sexta, das 9h às 17h (horário de Brasília), espalhado ao longo do dia. Antes de confirmar, confira o custo previsto e o uso da Kapso no mês.';

export default function PainelCampanhas({
  abrirNovoInicial,
  listaInicial: listaInicialProp,
}: PainelCampanhasProps) {
  const router = useRouter();
  const [dados, setDados] = useState<DadosCampanhas | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroCarregar, setErroCarregar] = useState<string | null>(null);
  const [aquecimento, setAquecimento] = useState<AquecimentoCarregado | null>(null);

  const [novoAberto, setNovoAberto] = useState(abrirNovoInicial);
  const [listaInicial, setListaInicial] = useState<string | null>(listaInicialProp ?? null);
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<ResultadoDisparo | null>(null);
  const [confirmarRetomada, setConfirmarRetomada] = useState<CampanhaGuardada | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const timerToast = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const mostrarToast = useCallback((texto: string) => {
    setToast(texto);
    if (timerToast.current) clearTimeout(timerToast.current);
    timerToast.current = setTimeout(() => setToast(''), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (timerToast.current) clearTimeout(timerToast.current);
    };
  }, []);

  useEffect(() => {
    if (abrirNovoInicial) {
      setNovoAberto(true);
      setListaInicial(listaInicialProp ?? null);
    }
  }, [abrirNovoInicial, listaInicialProp]);

  const carregar = useCallback(async (silencioso = false) => {
    try {
      const [corpo, listasCorpo] = await Promise.all([
        pedirJson('/api/campanhas'),
        pedirJson('/api/listas'),
      ]);
      const baseListas = Array.isArray(corpo.listas) ? (corpo.listas as OpcaoLista[]) : [];
      const prontasPorLista = new Map<string, number>();
      const listasDetalhe = Array.isArray(listasCorpo.listas)
        ? (listasCorpo.listas as Array<{ id?: unknown; prontas?: unknown }>)
        : [];
      for (const item of listasDetalhe) {
        if (item && typeof item.id === 'string' && typeof item.prontas === 'number') {
          prontasPorLista.set(item.id, item.prontas);
        }
      }
      const listas: ListaComProntas[] = baseListas.map((lista) => ({
        ...lista,
        prontas: prontasPorLista.get(lista.id) ?? 0,
      }));
      const campanhas = Array.isArray(corpo.campanhas)
        ? [...(corpo.campanhas as CampanhaGuardada[])]
        : [];
      campanhas.sort((a, b) => {
        if (a.criadoEm === b.criadoEm) return 0;
        return a.criadoEm < b.criadoEm ? 1 : -1;
      });
      setDados({
        listas,
        modelos: Array.isArray(corpo.modelos) ? (corpo.modelos as OpcaoModelo[]) : [],
        campanhas,
        usoKapsoMes: (corpo.usoKapsoMes as UsoKapsoMes | null) ?? null,
        limitePorDia:
          typeof corpo.limitePorDia === 'number' && Number.isFinite(corpo.limitePorDia)
            ? corpo.limitePorDia
            : 0,
      });
      setErroCarregar(null);
    } catch (falha) {
      if (!silencioso) {
        setErroCarregar(
          falha instanceof Error ? falha.message : 'Não foi possível carregar as campanhas.',
        );
      }
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  useEffect(() => {
    let ativo = true;
    fetch('/api/numero/aquecimento')
      .then((resposta) => (resposta.ok ? resposta.json() : null))
      .then((corpo: { resumo?: ResumoAquecimento | null } | null) => {
        if (ativo && corpo) setAquecimento({ resumo: corpo.resumo ?? null });
      })
      .catch(() => {
        if (ativo) setAquecimento(null);
      });
    return () => {
      ativo = false;
    };
  }, []);

  const temAtiva = dados?.campanhas.some((campanha) => campanha.status === 'ativa') ?? false;

  useEffect(() => {
    if (!temAtiva) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void carregar(true);
    }, INTERVALO_ATUALIZACAO_MS);
    function aoMudarVisibilidade() {
      if (document.visibilityState === 'visible') void carregar(true);
    }
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
    };
  }, [temAtiva, carregar]);

  const atualizarUrl = useCallback(
    (parametros: { novo?: boolean; lista?: string | null }) => {
      if (typeof window === 'undefined') return;
      const url = new URL(window.location.href);
      url.searchParams.delete('novo');
      url.searchParams.delete('lista');
      if (parametros.novo) url.searchParams.set('novo', '1');
      if (parametros.lista) url.searchParams.set('lista', parametros.lista);
      router.replace(`${url.pathname}${url.search}${url.hash}`, { scroll: false });
    },
    [router],
  );

  function abrirNovo() {
    setErroAcao(null);
    setListaInicial(null);
    setNovoAberto(true);
    atualizarUrl({ novo: true });
  }

  function fecharNovo() {
    setNovoAberto(false);
    setListaInicial(null);
    atualizarUrl({});
  }

  function aoCriar(resultado: ResultadoDisparo) {
    setNovoAberto(false);
    setListaInicial(null);
    setSucesso(resultado);
    atualizarUrl({});
    void carregar(true);
  }

  async function mudarCampanha(
    campanhaId: string,
    acao: 'pausar' | 'retomar' | 'cancelar',
  ): Promise<void> {
    await pedirJson(`/api/campanhas/${campanhaId}/acoes`, { acao });
    await carregar(true);
  }

  async function acaoDaLinha(campanha: CampanhaGuardada, acao: 'pausar' | 'retomar') {
    if (acao === 'retomar' && campanha.avisoPausa) {
      setConfirmarRetomada(campanha);
      return;
    }
    setErroAcao(null);
    try {
      await mudarCampanha(campanha.id, acao);
      mostrarToast(acao === 'pausar' ? 'Disparo pausado' : 'Disparo retomado');
    } catch (falha) {
      setErroAcao(falha instanceof Error ? falha.message : 'Não foi possível mudar a campanha.');
    }
  }

  async function confirmarRetomadaDaLinha() {
    if (!confirmarRetomada) return;
    await mudarCampanha(confirmarRetomada.id, 'retomar');
    mostrarToast('Disparo retomado');
    setConfirmarRetomada(null);
  }

  const campanhaDetalhe = detalheId
    ? (dados?.campanhas.find((campanha) => campanha.id === detalheId) ?? null)
    : null;

  return (
    <div className="ui-page" data-page="disparos">
      <CabecalhoPagina
        titulo="Disparos"
        descricao={DESCRICAO_DISPAROS}
        acoes={
          <Botao variante="primario" icone="enviar" onClick={abrirNovo} disabled={!dados}>
            Novo disparo
          </Botao>
        }
      />

      {carregando && !dados ? (
        <div aria-busy="true" aria-label="Carregando disparos">
          <p>Carregando disparos…</p>
        </div>
      ) : erroCarregar && !dados ? (
        <Vazio
          tom="erro"
          icone="alerta"
          titulo="Não foi possível carregar os disparos"
          descricao={
            <span role="alert" className="ui-field-error">
              {erroCarregar}
            </span>
          }
          acoes={
            <Botao
              onClick={() => {
                setCarregando(true);
                void carregar();
              }}
            >
              Tentar de novo
            </Botao>
          }
        />
      ) : !dados || dados.campanhas.length === 0 ? (
        <Vazio
          titulo="Nenhum disparo criado ainda"
          icone="enviar"
          descricao="Escolha uma operação com empresas prontas e uma mensagem aprovada para disparar."
          acoes={
            <Botao variante="primario" icone="enviar" onClick={abrirNovo}>
              Novo disparo
            </Botao>
          }
        />
      ) : (
        <>
          {erroCarregar ? (
            <p className={`ui-field-error ${estilos.rolagem}`} role="alert">
              {erroCarregar}
            </p>
          ) : null}
          {erroAcao ? (
            <p className={`ui-field-error ${estilos.rolagem}`} role="alert">
              {erroAcao}
            </p>
          ) : null}
          <section aria-label="Disparos criados">
            <ListaLinhas>
              {dados.campanhas.map((campanha) => {
                const aparencia = APARENCIA_STATUS_DISPARO[campanha.status];
                const progresso =
                  campanha.quantidade > 0 ? (campanha.enviadas / campanha.quantidade) * 100 : 0;
                const podePausar = campanha.status === 'ativa';
                const podeRetomar = campanha.status === 'pausada' || campanha.status === 'parada';
                return (
                  <li key={campanha.id}>
                    <div
                      className={`ui-list-row ${estilos.linhaDisparo}`}
                      onClick={() => setDetalheId(campanha.id)}
                    >
                      <Avatar nome={campanha.nome} />
                      <span className={`ui-list-main ${estilos.principal}`}>
                        <span className={`ui-list-title ${estilos.tituloLinha}`}>
                          <button
                            type="button"
                            className={estilos.nomeBotao}
                            onClick={(evento) => {
                              evento.stopPropagation();
                              setDetalheId(campanha.id);
                            }}
                          >
                            <strong>{campanha.nome}</strong>
                          </button>
                          <Etiqueta tom={aparencia.tom}>{aparencia.rotulo}</Etiqueta>
                        </span>
                        <span className={`ui-list-description ${estilos.subtitulo}`}>
                          {descricaoDoDisparo(campanha)}
                        </span>
                      </span>
                      <div className={estilos.progresso}>
                        <span className={estilos.progressoTexto}>
                          {campanha.enviadas} de {campanha.quantidade}
                        </span>
                        <Progresso porcentagem={progresso} />
                      </div>
                      {podePausar || podeRetomar ? (
                        <Botao
                          variante="suave"
                          tamanho="pequeno"
                          onClick={(evento) => {
                            evento.stopPropagation();
                            void acaoDaLinha(campanha, podePausar ? 'pausar' : 'retomar');
                          }}
                        >
                          {podePausar ? 'Pausar' : 'Retomar'}
                        </Botao>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ListaLinhas>
          </section>
        </>
      )}

      {novoAberto && dados ? (
        <ModalNovoDisparo
          key={listaInicial ?? 'sem-lista'}
          aberto={novoAberto}
          listaInicial={listaInicial}
          listas={dados.listas}
          modelos={dados.modelos}
          limitePorDia={dados.limitePorDia}
          usoKapsoMes={dados.usoKapsoMes}
          aquecimento={aquecimento}
          aoFechar={fecharNovo}
          aoCriar={aoCriar}
        />
      ) : null}

      {campanhaDetalhe ? (
        <ModalDetalheDisparo
          key={campanhaDetalhe.id}
          campanha={campanhaDetalhe}
          aoFechar={() => setDetalheId(null)}
          aoAtualizar={() => carregar(true)}
          aoToast={mostrarToast}
        />
      ) : null}

      {sucesso ? (
        <ModalSucessoDisparo
          quantidade={sucesso.quantidade}
          primeiroDia={sucesso.primeiroDia}
          aoFechar={() => setSucesso(null)}
        />
      ) : null}

      {confirmarRetomada ? (
        <ModalConfirmacao
          titulo="Retomar mesmo assim?"
          texto={textoConfirmacaoRetomada(confirmarRetomada.avisoPausa)}
          nomeOk="Retomar"
          tom="aviso"
          aoVoltar={() => setConfirmarRetomada(null)}
          aoConfirmar={confirmarRetomadaDaLinha}
        />
      ) : null}

      <Aviso texto={toast.length > 0 ? toast : null} />
    </div>
  );
}
