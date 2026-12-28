'use client';

import { useCallback, useEffect, useState } from 'react';
import { Botao, CabecalhoPagina, Etiqueta, Vazio } from '@/components/ui';
import { hojeEmBrasilia } from '@/lib/painel/datas';
import { ErroPedido, pedirJson } from '@/lib/painel/pedir-json';
import { plural } from '@/lib/painel/plural';
import type { DadosNumero } from '@/lib/numero/tipos';
import {
  DESCRICAO_NUMERO,
  faixasDegrau,
  medidor24h,
  medidorHoje,
  medidorMes,
  relatorioOrdenado,
  seloQualidade,
  ultimosDias,
} from '@/lib/numero/tela';
import { ROTULOS_QUALIDADE } from '@/lib/protecoes/qualidade';
import { SecaoAquecimento } from './aquecimento';
import { Medidor } from './medidor';
import { PerfilWhatsApp } from './perfil-whatsapp';
import estilos from './numero.module.css';

function formatarDiaCompleto(data: string): string {
  return data.split('-').reverse().join('/');
}

export default function PaginaNumero() {
  const [dados, setDados] = useState<DadosNumero | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    try {
      const corpo = await pedirJson('/api/numero', undefined, {
        erroPadrao: 'Não foi possível carregar o Número.',
      });
      setDados(corpo as unknown as DadosNumero);
      setErro(null);
    } catch (falha) {
      setErro(
        falha instanceof ErroPedido ? falha.message : 'Não foi possível falar com o servidor.',
      );
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function tentarCarregar() {
    setCarregando(true);
    setErro(null);
    void carregar();
  }

  const selo = dados ? seloQualidade(dados.qualidadeNumero) : null;

  return (
    <div className="ui-page" data-page="numero">
      <CabecalhoPagina
        titulo="Número"
        acoes={
          selo ? (
            <Etiqueta tom={selo.tom} className={estilos.seloQualidade ?? ''}>
              {selo.texto}
            </Etiqueta>
          ) : null
        }
      />

      {carregando ? (
        <div className={estilos.carregando} aria-busy="true" aria-label="Carregando o Número">
          <p>Carregando…</p>
        </div>
      ) : erro ? (
        <Vazio
          tom="erro"
          icone="alerta"
          titulo="Não foi possível carregar o Número"
          descricao={
            <span role="alert" className="ui-field-error">
              {erro}
            </span>
          }
          acoes={<Botao onClick={tentarCarregar}>Tentar de novo</Botao>}
        />
      ) : dados ? (
        <PainelNumero dados={dados} aoMudar={() => void carregar()} />
      ) : null}
    </div>
  );
}

function PainelNumero({ dados, aoMudar }: { dados: DadosNumero; aoMudar: () => void }) {
  const degrau = dados.aquecimento.resumo?.degrau ?? null;
  const faixas = faixasDegrau(degrau);
  const linhas = ultimosDias(dados.relatorio, hojeEmBrasilia());
  const relatorio = relatorioOrdenado(dados.relatorio);
  const qualidade = dados.qualidadeNumero ? ROTULOS_QUALIDADE[dados.qualidadeNumero] : 'não lida';
  const { sinais } = dados.aquecimento;
  const limiteHoje =
    sinais.limiteDiario === 0
      ? 'Nenhuma empresa hoje'
      : `${plural(sinais.limiteDiario, 'empresa', 'empresas')} por dia`;
  const uso = dados.uso;
  const usoValor = uso ? uso.mensagem.replace(/^Uso da Kapso no mês:\s*/, '') : 'não lido';
  const campanhas = dados.campanhasComAviso;
  const campanhasValor =
    campanhas.length === 0 ? 'Nenhuma' : plural(campanhas.length, 'campanha', 'campanhas');

  return (
    <>
      <div className="metrics" style={{ marginBottom: 18 }}>
        <Medidor rotulo="Hoje" medida={medidorHoje(dados.enviadosHoje, sinais.limiteDiario)} />
        <Medidor
          rotulo="Últimas 24 horas"
          medida={medidor24h(dados.enviados24h, dados.limite24h)}
        />
        <Medidor rotulo="Plano do mês" medida={medidorMes(dados.uso)} />
      </div>

      <ol className="asst-stepper" aria-label="Limite por dia">
        {faixas.map((faixa) => (
          <li
            key={faixa.valor}
            data-state={faixa.dataState}
            aria-current={faixa.estado === 'agora' ? 'step' : undefined}
          >
            <span className="n">{faixa.indice}</span>
            <span className={estilos.degrauTexto}>
              <strong>{faixa.valor} por dia</strong>
              <span className="meta">{faixa.rotulo}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className="cols">
        <section className="perfil-block" aria-labelledby="titulo-ultimos-dias">
          <div className="perfil-block-head">
            <h2 id="titulo-ultimos-dias">Últimos dias</h2>
          </div>
          <div className={estilos.tabelaWrap}>
            <table className="tb">
              <thead>
                <tr>
                  <th scope="col" style={{ width: '31%' }}>
                    Dia
                  </th>
                  <th scope="col" style={{ width: '23%' }}>
                    Entregues
                  </th>
                  <th scope="col" style={{ width: '23%' }}>
                    Lidas
                  </th>
                  <th scope="col" style={{ width: '23%' }}>
                    Respostas
                  </th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((linha, indice) => (
                  <tr key={linha.rotulo}>
                    <th scope="row" style={{ fontWeight: indice === 0 ? 700 : undefined }}>
                      {linha.rotulo}
                    </th>
                    <td>{linha.entregues ?? '—'}</td>
                    <td>{linha.lidas ?? '—'}</td>
                    <td>{linha.respostas ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className={estilos.maisDias}>
            <summary>Ver mais dias</summary>
            {relatorio.length === 0 ? (
              <p>Nenhum envio nos últimos 14 dias.</p>
            ) : (
              <div className={estilos.tabelaWrap}>
                <table className="tb" aria-label="Relatório diário dos últimos 14 dias">
                  <thead>
                    <tr>
                      <th scope="col">Dia</th>
                      <th scope="col">Entregues</th>
                      <th scope="col">Lidas</th>
                      <th scope="col">Respostas</th>
                      <th scope="col">Saídas</th>
                      <th scope="col">Qualidade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {relatorio.map((linha) => (
                      <tr key={linha.data}>
                        <th scope="row">{formatarDiaCompleto(linha.data)}</th>
                        <td>{linha.entregues}</td>
                        <td>{linha.lidas}</td>
                        <td>{linha.respostas}</td>
                        <td>{linha.saidas}</td>
                        <td>{ROTULOS_QUALIDADE[linha.qualidade]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </details>
        </section>

        <PerfilWhatsApp perfilInicial={dados.perfil} />
      </div>

      <div className={estilos.extras}>
        {dados.avisos.length > 0 ? (
          <ul
            role="alert"
            aria-label="Avisos do Número"
            className={`${estilos.aviso} ${estilos.avisoLista}`}
          >
            {dados.avisos.map((aviso) => (
              <li key={aviso}>{aviso}</li>
            ))}
          </ul>
        ) : null}

        <div className="cols">
          <section className="perfil-block" aria-labelledby="titulo-qualidade">
            <div className="perfil-block-head">
              <h2 id="titulo-qualidade">Qualidade e limites</h2>
            </div>
            <div className={estilos.linhas}>
              <div className="linha">
                <span>Qualidade</span>
                <strong>
                  {qualidade}
                  {dados.limiteTier ? ` · limite da Meta: ${dados.limiteTier}` : ''}
                </strong>
              </div>
              <div className="linha">
                <span>Limite de hoje</span>
                <strong>{limiteHoje}</strong>
              </div>
              <div className="linha">
                <span>Últimas 24 horas</span>
                <strong>
                  {dados.enviados24h} de {dados.limite24h}
                </strong>
              </div>
              <div className="linha">
                <span>Uso da Kapso no mês</span>
                <strong
                  role={uso && uso.nivel !== 'ok' ? 'alert' : undefined}
                  className={
                    uso?.nivel === 'bloqueado'
                      ? 'ui-field-error'
                      : uso?.nivel === 'aviso'
                        ? estilos.alertaAviso
                        : undefined
                  }
                >
                  {usoValor}
                </strong>
              </div>
              <div className="linha">
                <span>Dias seguidos de envio</span>
                <strong>{sinais.diasSeguidosDeEnvio ?? 'não lido'}</strong>
              </div>
              <div className="linha">
                <span>Campanhas pausadas ou paradas</span>
                <strong>{campanhasValor}</strong>
              </div>
            </div>
            {campanhas.length > 0 ? (
              <ul role="alert" aria-label="Campanhas pausadas ou paradas" className={estilos.lista}>
                {campanhas.map((campanha) => (
                  <li key={campanha.id}>
                    {campanha.nome} ({campanha.status}): {campanha.aviso ?? 'pausada à mão.'}
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="ui-metric-hint">
              Empresas diferentes nas últimas 24 horas. A fila nunca passa desse limite; o que sobra
              sai na rodada seguinte.
            </p>
            <p className="ui-metric-hint">{DESCRICAO_NUMERO}</p>
          </section>

          <SecaoAquecimento aquecimento={dados.aquecimento} aoMudar={aoMudar} />
        </div>
      </div>
    </>
  );
}
