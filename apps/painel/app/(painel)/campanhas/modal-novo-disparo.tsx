'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Botao, Campo, Modal, Segmentado } from '@/components/ui';
import { formatarReais } from '@/lib/campanhas/custo';
import {
  AVISO_SO_PRIMEIRO_BALAO,
  DIAS_DE_INICIO,
  DICA_DIAS_UTEIS,
  EXPLICACAO_BALAO_SEM_MODELO,
  MAX_DIAS_PROGRAMA,
  MODOS_ENVIO,
  avisoDoAquecimento,
  calcularPrevisaoDisparo,
  formatarDiaMes,
  listarDiasDeInicio,
  modeloAdmiteBalaoExtra,
  modelosEnviaveis,
  montarPedidoDisparo,
  textoDetalheCusto,
  type EntradaPrevisaoDisparo,
  type ModoEnvio,
} from '@/lib/campanhas/formulario';
import type { OpcaoModelo, UsoKapsoMes } from '@/lib/campanhas/tipos';
import { RITMO_PADRAO } from '@/lib/campanhas/validacao';
import type { ModeloGuardado } from '@/lib/modelos/tipos';
import { pedirJson } from '@/lib/painel/pedir-json';
import { plural } from '@/lib/painel/plural';
import { avaliarUsoKapsoMes } from '@/lib/protecoes/uso-kapso';
import estilos from './campanhas.module.css';
import { ModalConfirmacao } from './modal-confirmacao';
import type { AquecimentoCarregado, ListaComProntas, ResultadoDisparo } from './tipos-ui';

interface ModalNovoDisparoProps {
  aberto: boolean;
  listaInicial?: string | null;
  listas: ListaComProntas[];
  modelos: OpcaoModelo[];
  limitePorDia: number;
  usoKapsoMes: UsoKapsoMes | null;
  aquecimento: AquecimentoCarregado | null;
  aoFechar: () => void;
  aoCriar: (resultado: ResultadoDisparo) => void;
}

function numeroOuNaN(texto: string): number {
  const limpo = texto.trim();
  if (limpo.length === 0) return Number.NaN;
  return Number(limpo);
}

function textoEmpresas(quantidade: number): string {
  return plural(quantidade, 'empresa', 'empresas');
}

export function ModalNovoDisparo({
  aberto,
  listaInicial,
  listas,
  modelos,
  limitePorDia,
  usoKapsoMes,
  aquecimento,
  aoFechar,
  aoCriar,
}: ModalNovoDisparoProps) {
  const [agora] = useState(() => new Date());
  const diasOpcoes = useMemo(() => listarDiasDeInicio(agora, DIAS_DE_INICIO), [agora]);
  const modelosDisponiveis = useMemo(() => modelosEnviaveis(modelos), [modelos]);

  const [listaId, setListaId] = useState(() => {
    if (listaInicial && listas.some((lista) => lista.id === listaInicial)) return listaInicial;
    return listas.find((lista) => lista.prontas > 0)?.id ?? '';
  });
  const [modeloId, setModeloId] = useState(() => modelosDisponiveis[0]?.id ?? '');
  const [modo, setModo] = useState<ModoEnvio>('prog');
  const [inicioEm, setInicioEm] = useState(() => diasOpcoes[0]?.dia ?? '');
  const [porDiaTexto, setPorDiaTexto] = useState(() => {
    const padrao =
      limitePorDia >= 1
        ? Math.min(RITMO_PADRAO.empresasPorDia, limitePorDia)
        : RITMO_PADRAO.empresasPorDia;
    return String(padrao);
  });
  const [diasTexto, setDiasTexto] = useState(String(RITMO_PADRAO.dias));
  const [totalTexto, setTotalTexto] = useState('');
  const [baloesExtras, setBaloesExtras] = useState<number[]>([]);
  const [nome, setNome] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  const [criando, setCriando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [detalhesModelos, setDetalhesModelos] = useState<Record<string, ModeloGuardado>>({});

  useEffect(() => {
    let ativo = true;
    pedirJson('/api/modelos')
      .then((corpo) => {
        if (!ativo) return;
        const mapa: Record<string, ModeloGuardado> = {};
        const modelos = corpo.modelos as ModeloGuardado[] | undefined;
        if (Array.isArray(modelos)) {
          for (const modelo of modelos) {
            if (modelo && typeof modelo.id === 'string') mapa[modelo.id] = modelo;
          }
        }
        setDetalhesModelos(mapa);
      })
      .catch(() => {
        if (ativo) setDetalhesModelos({});
      });
    return () => {
      ativo = false;
    };
  }, []);

  const listaEscolhida = listas.find((lista) => lista.id === listaId) ?? null;
  const modeloEscolhido = modelos.find((modelo) => modelo.id === modeloId) ?? null;

  const entrada: EntradaPrevisaoDisparo = {
    modo,
    nome,
    listaId,
    modeloId,
    baloesExtras,
    prontas: listaEscolhida?.prontas ?? 0,
    limitePorDia,
    porDia: numeroOuNaN(porDiaTexto),
    dias: numeroOuNaN(diasTexto),
    total: numeroOuNaN(totalTexto),
    inicioEm,
    agora,
    modelo: modeloEscolhido
      ? {
          categoria: modeloEscolhido.categoria,
          baloesAprovados: modeloEscolhido.baloesAprovados,
        }
      : null,
  };
  const previsao = calcularPrevisaoDisparo(entrada);
  const pedido = montarPedidoDisparo(entrada);

  const avaliacaoUso = usoKapsoMes ? avaliarUsoKapsoMes(usoKapsoMes) : null;
  const usoTexto =
    usoKapsoMes && avaliacaoUso
      ? `${avaliacaoUso.mensagem}${
          usoKapsoMes.simulado ? ' (modo sandbox: nenhuma leitura real foi feita)' : ''
        }`
      : 'Uso da Kapso no mês: não foi possível ler agora.';
  const podeEnviar =
    previsao.ok && pedido !== null && !criando && avaliacaoUso?.podeConfirmar !== false;

  const avisoAquecimento = aquecimento ? avisoDoAquecimento(entrada, aquecimento.resumo) : null;

  const aprovados = modeloEscolhido?.baloesAprovados ?? [1];
  const modelosVazios = modelos.length > 0 && modelosDisponiveis.length === 0;
  const semBalaoExtra = modeloEscolhido !== null && !modeloAdmiteBalaoExtra(aprovados);

  function textoDaPrevia(): string {
    if (!modeloId) return 'Escolha a mensagem para ver a prévia.';
    const detalhe = detalhesModelos[modeloId];
    if (!detalhe) return 'Carregando o texto da mensagem…';
    const textos: string[] = [];
    const baloes = previsao.ok ? previsao.baloes : [1, ...baloesExtras];
    if (baloes.includes(1) && detalhe.legenda) textos.push(detalhe.legenda);
    if (baloes.includes(2) && detalhe.balao2) textos.push(detalhe.balao2);
    if (baloes.includes(3) && detalhe.balao3) textos.push(detalhe.balao3);
    return textos.join('\n\n') || 'O texto da mensagem aparece aqui.';
  }

  function aoEnviarFormulario(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!podeEnviar) return;
    setErros([]);
    setConfirmando(true);
  }

  async function confirmarDisparo() {
    if (criando) return;
    const pedidoAtual = montarPedidoDisparo(entrada);
    if (!pedidoAtual) {
      const mensagem = previsao.motivo ?? 'Não foi possível montar o disparo.';
      setErros([mensagem]);
      setConfirmando(false);
      throw new Error(mensagem);
    }
    setCriando(true);
    setErros([]);
    try {
      const corpo = await pedirJson('/api/campanhas', pedidoAtual);
      const campanha = corpo.campanha as { id?: unknown } | undefined;
      const resultado: ResultadoDisparo = {
        quantidade: previsao.quantidade,
        primeiroDia: previsao.primeiroDia,
        ...(typeof campanha?.id === 'string' ? { campanhaId: campanha.id } : {}),
      };
      setCriando(false);
      setConfirmando(false);
      aoCriar(resultado);
    } catch (falha) {
      const mensagem = falha instanceof Error ? falha.message : 'Não foi possível criar o disparo.';
      setCriando(false);
      setErros([mensagem]);
      throw falha instanceof Error ? falha : new Error(mensagem);
    }
  }

  const dicaModo =
    modo === 'prog'
      ? 'O painel envia sozinho a mesma quantidade em cada dia.'
      : 'Envia só esta leva. O resto da lista fica pronto para você disparar quando quiser.';

  const custoDetalhado = previsao.ok && previsao.custo ? textoDetalheCusto(previsao.custo) : null;

  return (
    <>
      <Modal
        aberto={aberto && !confirmando}
        aoFechar={aoFechar}
        titulo="Novo disparo"
        icone="enviar"
        tom="marca"
        tamanho="grande"
        aoEnviar={aoEnviarFormulario}
        rodape={
          <div className={estilos.rodapeDisparo}>
            <div className={estilos.rodapeResumo}>
              <span className={estilos.rodapeTextoResumo}>
                {previsao.ok ? previsao.resumo : 'Resumo do disparo'}
              </span>
              {previsao.ok && previsao.custoCentavos !== null ? (
                <strong
                  className={estilos.rodapeCusto}
                  aria-label={`Custo previsto: ${formatarReais(previsao.custoCentavos)}`}
                >
                  {formatarReais(previsao.custoCentavos)}
                </strong>
              ) : (
                <strong className={estilos.rodapeCusto}>—</strong>
              )}
              {!previsao.ok && previsao.motivo ? (
                <span className={estilos.rodapeMotivo} role="alert">
                  {previsao.motivo}
                </span>
              ) : null}
            </div>
            <div className={estilos.rodapeBotoes}>
              <Botao variante="fantasma" onClick={aoFechar} disabled={criando}>
                Cancelar
              </Botao>
              <Botao
                variante="primario"
                type="submit"
                icone="enviar"
                disabled={!podeEnviar}
                pendente={criando}
              >
                Disparar
              </Botao>
            </div>
          </div>
        }
      >
        <div className="form-grid">
          <Campo rotulo="Para" htmlFor="disparo-lista">
            <select
              id="disparo-lista"
              className="ui-select"
              value={listaId}
              onChange={(evento) => {
                setListaId(evento.target.value);
                setErros([]);
              }}
            >
              <option value="">Escolha uma lista…</option>
              {listas.map((lista) => (
                <option key={lista.id} value={lista.id} disabled={lista.prontas === 0}>
                  {`${lista.nome} (${plural(lista.prontas, 'pronta', 'prontas')})`}
                </option>
              ))}
            </select>
          </Campo>

          <Campo rotulo="Mensagem" htmlFor="disparo-mensagem">
            <select
              id="disparo-mensagem"
              className="ui-select"
              value={modeloId}
              onChange={(evento) => {
                setModeloId(evento.target.value);
                setBaloesExtras([]);
                setErros([]);
              }}
            >
              <option value="">
                {modelosVazios ? 'Nenhuma mensagem aprovada' : 'Escolha uma mensagem…'}
              </option>
              {modelosDisponiveis.map((modelo) => (
                <option key={modelo.id} value={modelo.id}>
                  {`${modelo.nome} — ${
                    modelo.categoria === 'marketing' ? 'Marketing' : 'Utilidade'
                  }`}
                </option>
              ))}
            </select>
          </Campo>

          <Campo rotulo="Como enviar" dica={dicaModo} className={estilos.campoInteiro ?? ''}>
            <Segmentado
              rotulo="Como enviar"
              opcoes={MODOS_ENVIO.map((opcao) => ({
                valor: opcao.valor,
                rotulo: opcao.rotulo,
              }))}
              valor={modo}
              aoEscolher={(valor) => {
                setModo(valor);
                setErros([]);
              }}
              preencher
            />
          </Campo>

          <Campo rotulo="Começa em" htmlFor="disparo-inicio">
            <select
              id="disparo-inicio"
              className="ui-select"
              value={inicioEm}
              onChange={(evento) => setInicioEm(evento.target.value)}
            >
              {diasOpcoes.map((opcao) => (
                <option key={opcao.dia} value={opcao.dia}>
                  {opcao.rotulo}
                </option>
              ))}
            </select>
          </Campo>

          {modo === 'prog' ? (
            <>
              <Campo
                rotulo="Mensagens por dia"
                htmlFor="disparo-por-dia"
                dica={`Até ${limitePorDia} por dia no seu número`}
              >
                <input
                  id="disparo-por-dia"
                  className="ui-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={Math.max(1, limitePorDia)}
                  value={porDiaTexto}
                  onChange={(evento) => {
                    setPorDiaTexto(evento.target.value);
                    setErros([]);
                  }}
                />
              </Campo>
              <Campo rotulo="Por quantos dias" htmlFor="disparo-dias" dica={DICA_DIAS_UTEIS}>
                <input
                  id="disparo-dias"
                  className="ui-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_DIAS_PROGRAMA}
                  value={diasTexto}
                  onChange={(evento) => {
                    setDiasTexto(evento.target.value);
                    setErros([]);
                  }}
                />
              </Campo>
            </>
          ) : (
            <Campo
              rotulo="Total"
              htmlFor="disparo-total"
              dica={`Até ${limitePorDia} por dia no seu número`}
            >
              <input
                id="disparo-total"
                className="ui-input"
                type="number"
                inputMode="numeric"
                min={1}
                max={Math.max(1, limitePorDia)}
                value={totalTexto}
                onChange={(evento) => {
                  setTotalTexto(evento.target.value);
                  setErros([]);
                }}
              />
            </Campo>
          )}

          {semBalaoExtra ? (
            <p className={`${estilos.vazioSecao} ${estilos.campoInteiro}`}>
              {AVISO_SO_PRIMEIRO_BALAO}
            </p>
          ) : (
            <fieldset className={`${estilos.blocoBaloes} ${estilos.campoInteiro}`}>
              <legend className={estilos.legenda}>Balões</legend>
              <label className={estilos.checkLinha}>
                <input type="checkbox" checked disabled readOnly />
                <span>1º balão (o modelo aprovado — sempre enviado)</span>
              </label>
              {([2, 3] as const).map((balao) => {
                const aprovado = aprovados.includes(balao);
                return (
                  <label key={balao} className={estilos.checkLinha}>
                    <input
                      type="checkbox"
                      disabled={!aprovado}
                      checked={baloesExtras.includes(balao)}
                      onChange={(evento) =>
                        setBaloesExtras((atuais) =>
                          evento.target.checked
                            ? [...atuais, balao]
                            : atuais.filter((atual) => atual !== balao),
                        )
                      }
                    />
                    <span>
                      {balao}º balão {!aprovado ? `— ${EXPLICACAO_BALAO_SEM_MODELO}` : ''}
                    </span>
                  </label>
                );
              })}
              {!modeloEscolhido ? (
                <p className={estilos.vazioSecao}>
                  Escolha a mensagem para ver quais balões podem sair.
                </p>
              ) : null}
            </fieldset>
          )}

          <Campo
            rotulo="Nome do disparo (opcional)"
            htmlFor="disparo-nome"
            className={estilos.campoInteiro ?? ''}
          >
            <input
              id="disparo-nome"
              className="ui-input"
              type="text"
              value={nome}
              onChange={(evento) => setNome(evento.target.value)}
            />
          </Campo>
        </div>

        <div className={estilos.previa}>
          <span className={estilos.rotuloSecao}>Prévia da mensagem</span>
          <div
            className={`bubble ${estilos.balaoPrevia}`}
            data-from="ia"
            role="group"
            aria-label="Prévia da mensagem"
          >
            {textoDaPrevia()}
          </div>
        </div>

        {modelosVazios ? (
          <p className="ui-field-error" role="alert">
            Nenhuma mensagem aprovada pela Meta para disparar.
          </p>
        ) : null}

        {erros.length > 0 ? (
          <ul className={`ui-field-error ${estilos.erroLista}`} role="alert">
            {erros.map((erro) => (
              <li key={erro}>{erro}</li>
            ))}
          </ul>
        ) : null}

        <div className="dialog-amount">
          {custoDetalhado ? <span className={estilos.detalheCusto}>{custoDetalhado}</span> : null}
          {avisoAquecimento ? (
            <span className={estilos.aviso} role="alert" aria-label="Aviso do aquecimento">
              {avisoAquecimento}
            </span>
          ) : null}
          <span
            className={estilos.aviso}
            role={avaliacaoUso && avaliacaoUso.nivel !== 'ok' ? 'alert' : undefined}
          >
            {usoTexto}
          </span>
        </div>
      </Modal>

      {aberto && confirmando ? (
        <ModalConfirmacao
          titulo={`Disparar para ${textoEmpresas(previsao.quantidade)}?`}
          texto={
            previsao.ok
              ? `Começa em ${formatarDiaMes(previsao.primeiroDia)}, às 9h. Custa até ${formatarReais(
                  previsao.custoCentavos ?? 0,
                )}.`
              : (previsao.motivo ?? 'Não foi possível montar o disparo.')
          }
          nomeOk="Disparar"
          tom="aviso"
          aoVoltar={() => {
            if (!criando) setConfirmando(false);
          }}
          aoConfirmar={confirmarDisparo}
        />
      ) : null}
    </>
  );
}
