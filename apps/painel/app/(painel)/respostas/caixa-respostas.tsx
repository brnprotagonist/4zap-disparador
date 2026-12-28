'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Avatar, Etiqueta, Icone } from '@/components/ui';
import { dataHoraEmBrasilia, horaEmBrasilia } from '@/lib/painel/apresentacao';
import { ehRotuloOptOut } from '@/lib/respostas/classificador';
import {
  contarConversas,
  filtrarConversas,
  montarConversas,
  montarItensDaConversa,
  rotuloClassificacao,
  type ConversaResposta,
  type FiltroConversas,
} from '@/lib/respostas/conversas';
import type { RespostaGuardada } from '@/lib/respostas/tipos';
import estilos from './respostas.module.css';

const FILTROS: readonly { valor: FiltroConversas; rotulo: string }[] = [
  { valor: 'todas', rotulo: 'Todas' },
  { valor: 'novas', rotulo: 'Novas' },
  { valor: 'sairam', rotulo: 'Saíram' },
];

interface CaixaRespostasProps {
  respostas: RespostaGuardada[];
  idInicial: string | null;
  hoje: string;
}

function nomeParaAvatar(conversa: ConversaResposta): string {
  return conversa.empresa || 'Empresa';
}

function contemResposta(conversa: ConversaResposta, id: string): boolean {
  return conversa.respostas.some((resposta) => resposta.id === id);
}

export function CaixaRespostas({ respostas, idInicial, hoje }: CaixaRespostasProps) {
  const router = useRouter();
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<FiltroConversas>('todas');
  const [lidasLocais, setLidasLocais] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [erroLidas, setErroLidas] = useState('');
  const [detalhesSobreposto, setDetalhesSobreposto] = useState(false);

  const conversas = useMemo(
    () => montarConversas(respostas, lidasLocais),
    [respostas, lidasLocais],
  );

  const [conversaChave, setConversaChave] = useState<string | null>(() => {
    if (idInicial) {
      return (
        conversas.find((conversa) => contemResposta(conversa, idInicial))?.telefoneE164 ?? null
      );
    }
    return conversas[0]?.telefoneE164 ?? null;
  });
  const [aberta, setAberta] = useState(
    () => idInicial !== null && conversas.some((conversa) => contemResposta(conversa, idInicial)),
  );
  const [painel, setPainel] = useState<'list' | 'chat' | 'details'>(() =>
    idInicial !== null && conversas.some((conversa) => contemResposta(conversa, idInicial))
      ? 'chat'
      : 'list',
  );

  const conversaAtiva = conversaChave
    ? (conversas.find((conversa) => conversa.telefoneE164 === conversaChave) ?? null)
    : null;
  const contagem = useMemo(() => contarConversas(conversas), [conversas]);
  const visiveis = useMemo(
    () => filtrarConversas(conversas, busca, filtro),
    [conversas, busca, filtro],
  );
  const itens = useMemo(
    () => (conversaAtiva ? montarItensDaConversa(conversaAtiva.respostas, hoje) : []),
    [conversaAtiva, hoje],
  );

  const idAnterior = useRef(idInicial);
  useEffect(() => {
    if (idAnterior.current === idInicial) return;
    idAnterior.current = idInicial;
    if (!idInicial) {
      setPainel('list');
      setAberta(false);
      setDetalhesSobreposto(false);
      return;
    }
    const conversa = conversas.find((item) => contemResposta(item, idInicial));
    if (conversa) {
      setConversaChave(conversa.telefoneE164);
      setAberta(true);
      setPainel('chat');
      setDetalhesSobreposto(false);
    }
  }, [idInicial, conversas]);

  const marcadasRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!aberta || !conversaAtiva) return;
    const novas = conversaAtiva.respostas.filter(
      (resposta) =>
        resposta.lidaEm === null &&
        !lidasLocais.has(resposta.id) &&
        !marcadasRef.current.has(resposta.id),
    );
    if (novas.length === 0) return;
    const ids = novas.map((resposta) => resposta.id);
    for (const id of ids) marcadasRef.current.add(id);
    setLidasLocais((atuais) => {
      const proximo = new Set(atuais);
      for (const id of ids) proximo.add(id);
      return proximo;
    });
    setErroLidas('');

    void (async () => {
      try {
        let resposta: Response;
        try {
          resposta = await fetch('/api/respostas/lidas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ respostaIds: ids }),
          });
        } catch {
          throw new Error('Não foi possível falar com o servidor. Tente de novo.');
        }
        if (!resposta.ok) {
          const dados = (await resposta.json().catch(() => ({}))) as {
            erros?: unknown;
            erro?: unknown;
          };
          const erros = Array.isArray(dados.erros) ? dados.erros : [];
          const primeiro = erros.find((item): item is string => typeof item === 'string');
          throw new Error(
            typeof dados.erro === 'string'
              ? dados.erro
              : (primeiro ?? 'Não foi possível marcar as respostas como lidas.'),
          );
        }
        router.refresh();
      } catch (falha) {
        setLidasLocais((atuais) => {
          const proximo = new Set(atuais);
          for (const id of ids) proximo.delete(id);
          return proximo;
        });
        setErroLidas(
          falha instanceof Error && falha.message
            ? falha.message
            : 'Não foi possível marcar as respostas como lidas.',
        );
      }
    })();
  }, [aberta, conversaAtiva, lidasLocais, router]);

  function atualizarIdNaUrl(id: string | null) {
    const endereco = new URL(window.location.href);
    if (id === null) {
      if (!endereco.searchParams.has('id')) return;
      endereco.searchParams.delete('id');
    } else {
      if (endereco.searchParams.get('id') === id) return;
      endereco.searchParams.set('id', id);
    }
    router.replace(`${endereco.pathname}${endereco.search}${endereco.hash}`, { scroll: false });
  }

  function abrirConversa(conversa: ConversaResposta) {
    setConversaChave(conversa.telefoneE164);
    setAberta(true);
    setPainel('chat');
    setDetalhesSobreposto(false);
    atualizarIdNaUrl(conversa.ultima.id);
  }

  function voltarParaLista() {
    setPainel('list');
    setAberta(false);
    setDetalhesSobreposto(false);
    atualizarIdNaUrl(null);
  }

  function abrirDetalhes() {
    setPainel('details');
    setDetalhesSobreposto(true);
  }

  function fecharDetalhes() {
    setPainel('chat');
    setDetalhesSobreposto(false);
  }

  return (
    <>
      {erroLidas ? (
        <p className={`ui-field-error ${estilos.erroLidas}`} role="alert">
          {erroLidas}
        </p>
      ) : null}

      <div
        className="inbox"
        data-list="open"
        data-details="open"
        data-pane={painel}
        data-details-overlay={detalhesSobreposto ? 'open' : 'closed'}
      >
        <section className="inbox-pane inbox-list" aria-label="Lista de respostas">
          <h2 className="sr-only">Mensagens recebidas</h2>
          <div className="list-tools">
            <label className="search">
              <span className="sr-only">Buscar resposta</span>
              <Icone nome="buscar" />
              <input
                className="ui-input"
                type="search"
                placeholder="Buscar"
                value={busca}
                onChange={(evento) => setBusca(evento.target.value)}
              />
            </label>
            <div className="chips" role="group" aria-label="Filtrar">
              {FILTROS.map((opcao) => (
                <button
                  key={opcao.valor}
                  type="button"
                  className="chip"
                  aria-pressed={filtro === opcao.valor}
                  onClick={() => setFiltro(opcao.valor)}
                >
                  {opcao.rotulo} <span className="n">{contagem[opcao.valor]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="pane-scroll">
            {visiveis.map((conversa) => (
              <button
                key={conversa.telefoneE164}
                type="button"
                className="convo-item"
                aria-current={
                  conversaAtiva?.telefoneE164 === conversa.telefoneE164 ? 'true' : undefined
                }
                data-attn={conversa.nova ? 'true' : undefined}
                onClick={() => abrirConversa(conversa)}
              >
                <Avatar nome={nomeParaAvatar(conversa)} />
                <span className="convo-item-main">
                  <span className="convo-item-top">
                    <strong>{conversa.empresa || '—'}</strong>
                    <time dateTime={conversa.ultima.recebidaEm}>
                      {horaEmBrasilia(conversa.ultima.recebidaEm)}
                    </time>
                  </span>
                  <span className="convo-item-preview">
                    {conversa.ultima.texto || '(sem texto)'}
                  </span>
                </span>
              </button>
            ))}
            {visiveis.length === 0 ? (
              <p className="need-empty">
                {conversas.length === 0 ? 'Nenhuma resposta recebida ainda.' : 'Nenhuma resposta.'}
              </p>
            ) : null}
          </div>
        </section>

        <section className="inbox-pane inbox-chat" aria-label="Conversa">
          {conversaAtiva ? (
            <div className="chat">
              <div className="chat-head">
                <button
                  type="button"
                  className="icon-button mobile-back"
                  aria-label="Voltar para a lista"
                  onClick={voltarParaLista}
                >
                  <Icone nome="seta-esquerda" />
                </button>
                <Avatar nome={nomeParaAvatar(conversaAtiva)} />
                <div className="chat-head-id">
                  <strong>{conversaAtiva.empresa || '—'}</strong>
                  <span>{conversaAtiva.telefoneMascarado || '—'}</span>
                </div>
                <button
                  type="button"
                  className={`icon-button ${estilos.botaoDetalhes}`}
                  aria-label="Ver dados da empresa"
                  onClick={abrirDetalhes}
                >
                  <Icone nome="pessoas" />
                </button>
              </div>
              <div className="chat-scroll">
                {itens.map((item) => {
                  if (item.tipo === 'dia') {
                    return (
                      <span className="day-sep" key={item.chave}>
                        {item.rotulo}
                      </span>
                    );
                  }
                  if (item.tipo === 'enviada') {
                    return (
                      <div
                        className="bubble"
                        data-from="ia"
                        style={{ whiteSpace: 'pre-line' }}
                        key={item.chave}
                      >
                        {item.texto}
                        <span className="bubble-meta">
                          <time title={item.dataHora}>{item.horario}</time>
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div className="bubble" data-from="cliente" key={item.chave}>
                      {item.texto}
                      <span className="bubble-meta">
                        <time title={item.dataHora}>{item.horario}</time>
                      </span>
                    </div>
                  );
                })}
                {conversaAtiva.bloqueada ? (
                  <span className="chat-event" data-tone="warning">
                    <Icone nome="cadeado" /> Bloqueada, não recebe mais
                  </span>
                ) : null}
              </div>
              <div className="chat-foot">
                <Icone nome="whatsapp" />
                <span>Responda pelo WhatsApp do celular.</span>
              </div>
            </div>
          ) : (
            <div className="chat">
              <div className="pane-scroll">
                <p className="need-empty">Selecione uma conversa.</p>
              </div>
            </div>
          )}
        </section>

        <aside className="inbox-pane inbox-details" aria-label="Detalhes">
          <div className="pane-head">
            <button
              type="button"
              className="icon-button mobile-back"
              aria-label="Voltar para a conversa"
              onClick={fecharDetalhes}
            >
              <Icone nome="seta-esquerda" />
            </button>
            <h2>Empresa</h2>
            {detalhesSobreposto ? (
              <button
                type="button"
                className={`icon-button ${estilos.fecharOverlay}`}
                aria-label="Fechar detalhes"
                onClick={fecharDetalhes}
              >
                <Icone nome="fechar" />
              </button>
            ) : null}
          </div>
          <div className="pane-scroll">
            <div className="details">
              {conversaAtiva ? (
                <>
                  <div className="details-id">
                    <Avatar nome={nomeParaAvatar(conversaAtiva)} tamanho="grande" />
                    <div>
                      <h3 className={estilos.quebra}>{conversaAtiva.empresa || '—'}</h3>
                      <span>
                        <span className="sr-only">Quem: </span>
                        {conversaAtiva.telefoneMascarado || '—'}
                      </span>
                    </div>
                  </div>
                  <div className="kv">
                    <span className="eyebrow">Situação</span>
                    <span>
                      <Etiqueta tom={conversaAtiva.saiu ? 'aviso' : 'sucesso'}>
                        {conversaAtiva.saiu ? 'Bloqueada' : 'Respondeu'}
                      </Etiqueta>
                    </span>
                  </div>
                  <div className="kv">
                    <span className="eyebrow">Disparo</span>
                    <span className={`kv-value ${estilos.quebra}`}>
                      <span className="sr-only">Campanha: </span>
                      {conversaAtiva.campanha || '—'}
                    </span>
                  </div>
                  <div className="kv">
                    <span className="eyebrow">Mensagem</span>
                    <span className={`kv-value ${estilos.quebra}`}>
                      {conversaAtiva.mensagem || '—'}
                    </span>
                  </div>
                  <div className="kv">
                    <span className="eyebrow">Classificação</span>
                    <span className={`kv-value ${estilos.quebra}`}>
                      {rotuloClassificacao(conversaAtiva.classificacao)}
                      {conversaAtiva.classificacao !== null &&
                      ehRotuloOptOut(conversaAtiva.classificacao)
                        ? ' — entrou em “não aceitou contato”'
                        : ''}
                    </span>
                  </div>
                  <div className="kv">
                    <span className="eyebrow">Hora</span>
                    <span className={`kv-value ${estilos.quebra}`}>
                      {dataHoraEmBrasilia(conversaAtiva.ultima.recebidaEm)}
                    </span>
                  </div>
                </>
              ) : (
                <p>Nenhuma conversa selecionada.</p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
