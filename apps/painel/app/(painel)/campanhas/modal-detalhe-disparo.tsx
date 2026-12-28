'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Botao, Modal, Progresso } from '@/components/ui';
import {
  contarEnviosPorDia,
  resumoEnviosPorStatus,
  temStatusForaDoResumo,
} from '@/lib/campanhas/detalhe';
import { formatarDiaMes } from '@/lib/campanhas/formulario';
import {
  AVISO_PAUSA_PADRAO,
  acoesDoDisparo,
  aparenciaDoDisparo,
  mensagensRestantes,
  textoCancelamento,
  textoConfirmacaoRetomada,
} from '@/lib/campanhas/tela';
import {
  ROTULOS_STATUS_ENVIO,
  type CampanhaGuardada,
  type EnvioGuardado,
} from '@/lib/campanhas/tipos';
import { pedirJson } from '@/lib/painel/pedir-json';
import { plural } from '@/lib/painel/plural';
import { mascararTelefone } from '@/lib/telefone';
import estilos from './campanhas.module.css';
import { ModalConfirmacao } from './modal-confirmacao';

type AcaoCampanha = 'pausar' | 'retomar' | 'cancelar';

interface ModalDetalheDisparoProps {
  campanha: CampanhaGuardada;
  aoFechar: () => void;
  aoAtualizar: () => Promise<void>;
  aoToast: (texto: string) => void;
}

function essaPausa(campanha: CampanhaGuardada): boolean {
  return campanha.status === 'pausada' || campanha.status === 'parada';
}

export function ModalDetalheDisparo({
  campanha,
  aoFechar,
  aoAtualizar,
  aoToast,
}: ModalDetalheDisparoProps) {
  const [envios, setEnvios] = useState<EnvioGuardado[] | null>(null);
  const [carregandoEnvios, setCarregandoEnvios] = useState(true);
  const [erroEnvios, setErroEnvios] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [resolvendo, setResolvendo] = useState<string | null>(null);
  const [confirmacao, setConfirmacao] = useState<'cancelar' | 'retomar' | null>(null);

  const carregarEnvios = useCallback(async () => {
    setCarregandoEnvios(true);
    try {
      const dados = await pedirJson(`/api/campanhas/${campanha.id}`);
      const lista = Array.isArray(dados.envios) ? (dados.envios as EnvioGuardado[]) : [];
      setEnvios(lista);
      setErroEnvios(null);
    } catch (falha) {
      setErroEnvios(falha instanceof Error ? falha.message : 'Não foi possível listar os envios.');
    } finally {
      setCarregandoEnvios(false);
    }
  }, [campanha.id]);

  useEffect(() => {
    void carregarEnvios();
  }, [carregarEnvios]);

  const enviosPorDia = useMemo(() => contarEnviosPorDia(envios ?? []), [envios]);

  const resumoPorStatus = temStatusForaDoResumo(campanha.enviosPorStatus)
    ? resumoEnviosPorStatus(campanha.enviosPorStatus)
    : '';
  const porcentagem = campanha.quantidade > 0 ? (campanha.enviadas / campanha.quantidade) * 100 : 0;

  const linhas: Array<{ rotulo: string; valor: string | number }> = [
    {
      rotulo: 'Mensagem',
      valor: `${campanha.mensagem} (${campanha.categoria === 'marketing' ? 'marketing' : 'utilidade'})`,
    },
    { rotulo: 'Operação', valor: campanha.lista },
    {
      rotulo: 'Ritmo',
      valor: `${plural(campanha.quantidade, 'empresa', 'empresas')} em ${plural(
        campanha.dias,
        'dia',
        'dias',
      )} a ${campanha.empresasPorDia}/dia`,
    },
    { rotulo: 'Balões', valor: campanha.baloes.join(', ') },
    { rotulo: 'Status', valor: aparenciaDoDisparo(campanha).rotulo },
    { rotulo: 'Na fila', valor: campanha.naFila },
    { rotulo: 'Enviadas', valor: `${campanha.enviadas} de ${campanha.quantidade}` },
    { rotulo: 'Entregues', valor: campanha.entregues },
    { rotulo: 'Lidas', valor: campanha.lidas },
    { rotulo: 'Respostas', valor: campanha.respostas },
    { rotulo: 'Falhas', valor: campanha.falhas },
    ...(campanha.incertos > 0 ? [{ rotulo: 'Incerto (conferir)', valor: campanha.incertos }] : []),
    ...(resumoPorStatus ? [{ rotulo: 'Por status', valor: resumoPorStatus }] : []),
  ];

  async function executarAcao(acao: AcaoCampanha): Promise<void> {
    await pedirJson(`/api/campanhas/${campanha.id}/acoes`, { acao });
    await aoAtualizar();
  }

  async function acaoSemConfirmar(acao: 'pausar' | 'retomar') {
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    try {
      await executarAcao(acao);
      aoToast(acao === 'pausar' ? 'Disparo pausado' : 'Disparo retomado');
      if (acao === 'retomar') void carregarEnvios();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível mudar a campanha.');
    } finally {
      setOcupado(false);
    }
  }

  function pedirRetomada() {
    if (essaPausa(campanha) && campanha.avisoPausa) {
      setConfirmacao('retomar');
      return;
    }
    void acaoSemConfirmar('retomar');
  }

  async function confirmarAcaoPendente() {
    if (!confirmacao) return;
    const acao = confirmacao;
    await executarAcao(acao);
    if (acao === 'cancelar') {
      aoToast('Disparo cancelado');
      setConfirmacao(null);
      aoFechar();
      return;
    }
    aoToast('Disparo retomado');
    setConfirmacao(null);
    void carregarEnvios();
  }

  async function resolverIncerto(envioId: string, resultado: 'saiu' | 'nao_saiu') {
    if (resolvendo) return;
    setResolvendo(envioId);
    setErro(null);
    try {
      await pedirJson(`/api/campanhas/envios/${envioId}/resolver`, { resultado });
      await Promise.all([carregarEnvios(), aoAtualizar()]);
      aoToast(resultado === 'saiu' ? 'Conferido' : 'Marcada como não enviada');
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível resolver o envio.');
    } finally {
      setResolvendo(null);
    }
  }

  const acoes = acoesDoDisparo(campanha.status);
  const cancelarDisponivel = acoes.cancelar;
  const pausarDisponivel = acoes.pausar;
  const retomarDisponivel = acoes.retomar;
  const temRodape = cancelarDisponivel || pausarDisponivel || retomarDisponivel;

  return (
    <>
      <Modal
        aberto={confirmacao === null}
        aoFechar={aoFechar}
        titulo={campanha.nome}
        icone={essaPausa(campanha) ? 'alerta' : 'enviar'}
        tom={
          campanha.status === 'parada'
            ? 'perigo'
            : campanha.status === 'pausada'
              ? 'aviso'
              : 'marca'
        }
        tamanho="medio"
        rodape={
          temRodape ? (
            <>
              {cancelarDisponivel ? (
                <span className={estilos.espacador}>
                  <Botao
                    variante="perigo-fantasma"
                    onClick={() => setConfirmacao('cancelar')}
                    disabled={ocupado}
                  >
                    Cancelar disparo
                  </Botao>
                </span>
              ) : null}
              {pausarDisponivel ? (
                <Botao
                  variante="primario"
                  onClick={() => void acaoSemConfirmar('pausar')}
                  disabled={ocupado}
                >
                  Pausar
                </Botao>
              ) : null}
              {retomarDisponivel ? (
                <Botao variante="primario" icone="play" onClick={pedirRetomada} disabled={ocupado}>
                  Retomar
                </Botao>
              ) : null}
            </>
          ) : undefined
        }
      >
        <Progresso porcentagem={porcentagem} className={estilos.progressoDetalhe ?? ''} />

        {essaPausa(campanha) || campanha.avisoPausa ? (
          <p className={`ui-field-error ${estilos.aviso}`} role="alert">
            {`Atenção: campanha ${campanha.status}. ${campanha.avisoPausa ?? AVISO_PAUSA_PADRAO}`}
          </p>
        ) : null}

        <div className={estilos.linhasDetalhe}>
          {linhas.map((linha) => (
            <div className="linha" key={linha.rotulo}>
              <span>{linha.rotulo}</span>
              <strong>{linha.valor}</strong>
            </div>
          ))}
        </div>

        <section className={estilos.secaoDetalhe} aria-label="Envios por dia">
          <h3>Envios por dia</h3>
          {carregandoEnvios && envios === null ? (
            <p className={estilos.vazioSecao}>Carregando envios…</p>
          ) : erroEnvios && envios === null ? (
            <p className="ui-field-error" role="alert">
              {erroEnvios}
            </p>
          ) : enviosPorDia.length === 0 ? (
            <p className={estilos.vazioSecao}>Nenhum envio agendado ainda.</p>
          ) : (
            <ul className={estilos.itensDia}>
              {enviosPorDia.map((dia) => (
                <li className="linha" key={dia.dia}>
                  <span>{formatarDiaMes(dia.dia)}</span>
                  <strong>{dia.total}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>

        <details className={estilos.detalhesEnvios}>
          <summary>Envios ({envios?.length ?? 0})</summary>
          {carregandoEnvios && envios === null ? (
            <p className={estilos.vazioSecao}>Carregando envios…</p>
          ) : erroEnvios ? (
            <p className="ui-field-error" role="alert">
              {erroEnvios}
            </p>
          ) : envios && envios.length > 0 ? (
            <ul className={estilos.listaEnvios}>
              {envios.map((envio) => (
                <li key={envio.id} className={estilos.itemEnvio}>
                  <div className={estilos.topoEnvio}>
                    <strong>{envio.razaoSocial}</strong>
                    <span>{ROTULOS_STATUS_ENVIO[envio.status]}</span>
                  </div>
                  <span>{mascararTelefone(envio.telefoneE164)}</span>
                  <span>Agendado para {new Date(envio.agendadoPara).toLocaleString('pt-BR')}</span>
                  {envio.ultimoErro ? (
                    <span className={estilos.erroEnvio}>Erro: {envio.ultimoErro}</span>
                  ) : null}
                  {envio.status === 'incerto' ? (
                    <div className={estilos.incerto}>
                      <span>Esta mensagem saiu?</span>
                      <div className={estilos.acoesLinha}>
                        <Botao
                          tamanho="pequeno"
                          variante="primario"
                          disabled={resolvendo !== null}
                          onClick={() => void resolverIncerto(envio.id, 'saiu')}
                        >
                          Saiu
                        </Botao>
                        <Botao
                          tamanho="pequeno"
                          disabled={resolvendo !== null}
                          onClick={() => void resolverIncerto(envio.id, 'nao_saiu')}
                        >
                          Não saiu
                        </Botao>
                      </div>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className={estilos.vazioSecao}>Nenhum envio encontrado.</p>
          )}
        </details>

        {erro ? (
          <p className="ui-field-error" role="alert">
            {erro}
          </p>
        ) : null}
      </Modal>

      {confirmacao === 'cancelar' ? (
        <ModalConfirmacao
          titulo="Cancelar este disparo?"
          texto={textoCancelamento(mensagensRestantes(campanha))}
          nomeOk="Cancelar disparo"
          tom="perigo"
          aoVoltar={() => setConfirmacao(null)}
          aoConfirmar={confirmarAcaoPendente}
        />
      ) : null}

      {confirmacao === 'retomar' ? (
        <ModalConfirmacao
          titulo="Retomar mesmo assim?"
          texto={textoConfirmacaoRetomada(campanha.avisoPausa)}
          nomeOk="Retomar"
          tom="aviso"
          aoVoltar={() => setConfirmacao(null)}
          aoConfirmar={confirmarAcaoPendente}
        />
      ) : null}
    </>
  );
}
