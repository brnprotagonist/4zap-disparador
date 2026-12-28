'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Aviso,
  Avatar,
  Botao,
  Etiqueta,
  Icone,
  LinhaLista,
  ListaLinhas,
  Modal,
} from '@/components/ui';
import { horaEmBrasilia } from '@/lib/painel/apresentacao';
import type { Pendencia, ResumoPainel } from '@/lib/painel/tipos';
import estilos from './hoje.module.css';

type PendenciaEnvio = Extract<Pendencia, { tipo: 'envio_incerto' }>;
type PendenciaCampanha = Extract<Pendencia, { tipo: 'campanha_pausada' }>;

function chaveDaPendencia(pendencia: Pendencia): string {
  if (pendencia.tipo === 'envio_incerto') return `envio:${pendencia.envioId}`;
  if (pendencia.tipo === 'campanha_pausada') return `campanha:${pendencia.campanhaId}`;
  return `resposta:${pendencia.respostaId}`;
}

function mensagemDe(falha: unknown, padrao: string): string {
  return falha instanceof Error && falha.message ? falha.message : padrao;
}

async function postar(url: string, corpo: unknown): Promise<void> {
  let resposta: Response;
  try {
    resposta = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
  } catch {
    throw new Error('Não foi possível falar com o servidor. Tente de novo.');
  }
  const dados = (await resposta.json().catch(() => ({}))) as { erros?: unknown; erro?: unknown };
  if (!resposta.ok) {
    const erros = Array.isArray(dados.erros) ? dados.erros : [];
    const primeiro = erros.find((item): item is string => typeof item === 'string');
    const mensagem =
      typeof dados.erro === 'string'
        ? dados.erro
        : (primeiro ?? `Não foi possível concluir a ação (HTTP ${resposta.status}).`);
    throw new Error(mensagem);
  }
}

function textoDoCancelamento(pendencia: PendenciaCampanha): string {
  const restantes = Math.max(pendencia.total - pendencia.enviadas, 0);
  return restantes === 1
    ? '1 mensagem não será enviada.'
    : `${restantes} mensagens não serão enviadas.`;
}

interface PendenciasProps {
  resumo: ResumoPainel;
  abrirInicial: boolean;
}

export function Pendencias({ resumo, abrirInicial }: PendenciasProps) {
  const router = useRouter();
  const [aberto, setAberto] = useState(abrirInicial);
  const [resolvidos, setResolvidos] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [pendente, setPendente] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const [confirmar, setConfirmar] = useState<PendenciaCampanha | null>(null);
  const [toast, setToast] = useState('');
  const timerToast = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const mostrarToast = useCallback((texto: string) => {
    setToast(texto);
    if (timerToast.current) clearTimeout(timerToast.current);
    timerToast.current = setTimeout(() => setToast(''), 5000);
  }, []);

  useEffect(() => {
    if (abrirInicial) setAberto(true);
  }, [abrirInicial]);

  useEffect(
    () => () => {
      if (timerToast.current) clearTimeout(timerToast.current);
    },
    [],
  );

  const pendencias = resumo.pendencias.filter(
    (pendencia) => !resolvidos.has(chaveDaPendencia(pendencia)),
  );
  const paraResolver = pendencias.filter(
    (pendencia): pendencia is PendenciaEnvio | PendenciaCampanha =>
      pendencia.tipo !== 'resposta_nova',
  );

  function atualizarParametroPendencias(ativo: boolean) {
    const endereco = new URL(window.location.href);
    if (ativo && endereco.searchParams.get('pendencias') === '1') return;
    if (!ativo && !endereco.searchParams.has('pendencias')) return;
    if (ativo) endereco.searchParams.set('pendencias', '1');
    else endereco.searchParams.delete('pendencias');
    router.replace(`${endereco.pathname}${endereco.search}${endereco.hash}`, { scroll: false });
  }

  function abrirPendencias() {
    setErro('');
    setAberto(true);
    atualizarParametroPendencias(true);
  }

  function fecharPendencias() {
    if (pendente !== null) return;
    setAberto(false);
    setConfirmar(null);
    setErro('');
    atualizarParametroPendencias(false);
  }

  function marcarResolvido(chave: string) {
    setResolvidos((atuais) => new Set(atuais).add(chave));
  }

  async function resolverEnvio(pendencia: PendenciaEnvio, resultado: 'saiu' | 'nao_saiu') {
    const chave = `envio:${pendencia.envioId}`;
    setPendente(`${chave}:${resultado}`);
    setErro('');
    try {
      await postar(`/api/campanhas/envios/${encodeURIComponent(pendencia.envioId)}/resolver`, {
        resultado,
      });
      marcarResolvido(chave);
      mostrarToast(
        resultado === 'saiu' ? 'Envio marcado como saiu.' : 'Envio marcado como não saiu.',
      );
      router.refresh();
    } catch (falha) {
      setErro(mensagemDe(falha, 'Não foi possível resolver o envio.'));
    } finally {
      setPendente(null);
    }
  }

  async function retomarCampanha(pendencia: PendenciaCampanha) {
    const chave = `campanha:${pendencia.campanhaId}`;
    setPendente(`${chave}:retomar`);
    setErro('');
    try {
      await postar(`/api/campanhas/${encodeURIComponent(pendencia.campanhaId)}/acoes`, {
        acao: 'retomar',
      });
      marcarResolvido(chave);
      mostrarToast('Disparo retomado.');
      router.refresh();
    } catch (falha) {
      setErro(mensagemDe(falha, 'Não foi possível retomar o disparo.'));
    } finally {
      setPendente(null);
    }
  }

  async function cancelarCampanha(pendencia: PendenciaCampanha) {
    const chave = `campanha:${pendencia.campanhaId}`;
    setPendente(`${chave}:cancelar`);
    setErro('');
    try {
      await postar(`/api/campanhas/${encodeURIComponent(pendencia.campanhaId)}/acoes`, {
        acao: 'cancelar',
      });
      marcarResolvido(chave);
      setConfirmar(null);
      mostrarToast('Disparo cancelado.');
      router.refresh();
    } catch (falha) {
      setErro(mensagemDe(falha, 'Não foi possível cancelar o disparo.'));
    } finally {
      setPendente(null);
    }
  }

  return (
    <>
      <section className="ui-section" aria-label="Pendências">
        <div className="needs-group">
          <div className="needs-group-head">
            <span className="tile" data-tone="warning" aria-hidden="true">
              <Icone nome="bandeira" />
            </span>
            Pendências
            <span className="count-badge">{pendencias.length}</span>
          </div>
          {pendencias.length === 0 ? (
            <ListaLinhas>
              <li>
                <div className="need-empty">
                  <Icone nome="check" /> Está tudo em dia.
                </div>
              </li>
            </ListaLinhas>
          ) : (
            <ListaLinhas>
              {pendencias.map((pendencia) => {
                const chave = chaveDaPendencia(pendencia);
                if (pendencia.tipo === 'envio_incerto') {
                  return (
                    <LinhaLista key={chave} className="need-row">
                      <Avatar nome={pendencia.empresa || 'Empresa'} />
                      <span className={`ui-list-main ${estilos.principal}`}>
                        <span className="ui-list-title">
                          <strong className={estilos.quebra}>{pendencia.empresa || '—'}</strong>
                        </span>
                        <span className={`expects ${estilos.quebra}`}>A mensagem saiu?</span>
                        <span className="since">{horaEmBrasilia(pendencia.em)}</span>
                      </span>
                      <div className="need-actions">
                        <Botao variante="suave" tamanho="pequeno" onClick={abrirPendencias}>
                          Resolver
                        </Botao>
                      </div>
                    </LinhaLista>
                  );
                }
                if (pendencia.tipo === 'campanha_pausada') {
                  return (
                    <LinhaLista key={chave} className="need-row">
                      <Avatar nome={pendencia.campanha || 'Campanha'} />
                      <span className={`ui-list-main ${estilos.principal}`}>
                        <span className="ui-list-title">
                          <strong className={estilos.quebra}>{pendencia.campanha || '—'}</strong>
                        </span>
                        <span className={`expects ${estilos.quebra}`}>
                          {pendencia.motivo || '—'}
                        </span>
                        <span className="since">
                          {pendencia.enviadas} de {pendencia.total} enviadas
                        </span>
                      </span>
                      <div className="need-actions">
                        <Botao variante="suave" tamanho="pequeno" onClick={abrirPendencias}>
                          Resolver
                        </Botao>
                      </div>
                    </LinhaLista>
                  );
                }
                return (
                  <LinhaLista key={chave} className="need-row">
                    <Avatar nome={pendencia.empresa || 'Empresa'} />
                    <span className={`ui-list-main ${estilos.principal}`}>
                      <span className="ui-list-title">
                        <strong className={estilos.quebra}>{pendencia.empresa || '—'}</strong>
                      </span>
                      <span className={`expects ${estilos.quebra}`}>
                        {pendencia.texto || '(sem texto)'}
                      </span>
                      <span className="since">{horaEmBrasilia(pendencia.em)}</span>
                    </span>
                    <div className="need-actions">
                      <Link
                        href={`/respostas?id=${encodeURIComponent(pendencia.respostaId)}`}
                        className="ui-button"
                        data-variant="soft"
                        data-size="sm"
                      >
                        Abrir
                      </Link>
                    </div>
                  </LinhaLista>
                );
              })}
            </ListaLinhas>
          )}
        </div>
      </section>

      <Modal
        aberto={aberto}
        aoFechar={fecharPendencias}
        titulo="Esperando você"
        icone="alerta"
        tom="aviso"
        tamanho="medio"
      >
        {!confirmar && erro ? (
          <p className="ui-field-error" role="alert">
            {erro}
          </p>
        ) : null}
        {!confirmar ? (
          paraResolver.length === 0 ? (
            <div className="waiting-done">
              <Icone nome="check-circulo" />
              <h3>Tudo resolvido</h3>
            </div>
          ) : (
            paraResolver.map((pendencia) => {
              if (pendencia.tipo === 'envio_incerto') {
                const chave = `envio:${pendencia.envioId}`;
                const pendenteSaiu = pendente === `${chave}:saiu`;
                const pendenteNaoSaiu = pendente === `${chave}:nao_saiu`;
                return (
                  <article className="ui-pending" key={chave}>
                    <div className="ui-pending-head">
                      <Avatar nome={pendencia.empresa || 'Empresa'} />
                      <div className="ui-pending-id">
                        <strong className={estilos.quebra}>{pendencia.empresa || '—'}</strong>
                        <span>
                          {pendencia.campanha || '—'}, {horaEmBrasilia(pendencia.em)}
                        </span>
                      </div>
                    </div>
                    <p className="ui-pending-expects">Esta mensagem saiu?</p>
                    <div className="ui-pending-foot">
                      <span className="ui-field-hint">Confira a conversa no celular.</span>
                      <span className={estilos.acaoCard}>
                        <Botao
                          onClick={() => void resolverEnvio(pendencia, 'nao_saiu')}
                          pendente={pendenteNaoSaiu}
                          disabled={pendente !== null}
                        >
                          Não saiu
                        </Botao>
                        <Botao
                          variante="primario"
                          icone="check"
                          onClick={() => void resolverEnvio(pendencia, 'saiu')}
                          pendente={pendenteSaiu}
                          disabled={pendente !== null}
                        >
                          Saiu
                        </Botao>
                      </span>
                    </div>
                  </article>
                );
              }
              const chave = `campanha:${pendencia.campanhaId}`;
              return (
                <article className="ui-pending" key={chave}>
                  <div className="ui-pending-head">
                    <Avatar nome={pendencia.campanha || 'Campanha'} />
                    <div className="ui-pending-id">
                      <strong className={estilos.quebra}>{pendencia.campanha || '—'}</strong>
                      <span>
                        {pendencia.enviadas} de {pendencia.total} enviadas
                      </span>
                    </div>
                    <Etiqueta tom="aviso">Pausado</Etiqueta>
                  </div>
                  <p className={`ui-pending-expects ${estilos.quebra}`}>
                    {pendencia.motivo || '—'}
                  </p>
                  <div className="ui-pending-foot">
                    <Botao
                      variante="perigo-fantasma"
                      onClick={() => {
                        setErro('');
                        setConfirmar(pendencia);
                      }}
                      disabled={pendente !== null}
                    >
                      Cancelar disparo
                    </Botao>
                    <Botao
                      variante="primario"
                      icone="play"
                      onClick={() => void retomarCampanha(pendencia)}
                      pendente={pendente === `${chave}:retomar`}
                      disabled={pendente !== null}
                    >
                      Retomar
                    </Botao>
                  </div>
                </article>
              );
            })
          )
        ) : null}
      </Modal>

      <Modal
        aberto={confirmar !== null}
        aoFechar={() => {
          if (pendente !== null) return;
          setConfirmar(null);
          setErro('');
        }}
        titulo="Cancelar este disparo?"
        icone="alerta"
        tom="perigo"
        tamanho="pequeno"
        rodape={
          <>
            <Botao
              variante="fantasma"
              onClick={() => {
                setConfirmar(null);
                setErro('');
              }}
              disabled={pendente !== null}
            >
              Voltar
            </Botao>
            <Botao
              variante="perigo"
              onClick={() => {
                if (confirmar) void cancelarCampanha(confirmar);
              }}
              pendente={
                confirmar !== null && pendente === `campanha:${confirmar.campanhaId}:cancelar`
              }
              disabled={pendente !== null}
            >
              Cancelar disparo
            </Botao>
          </>
        }
      >
        {erro ? (
          <p className="ui-field-error" role="alert">
            {erro}
          </p>
        ) : null}
        <p className="lead">{confirmar ? textoDoCancelamento(confirmar) : ''}</p>
      </Modal>

      <Aviso texto={toast.length > 0 ? toast : null} />
    </>
  );
}
