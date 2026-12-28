'use client';

import { useCallback, useEffect, useState } from 'react';
import { Botao, CabecalhoPagina, Etiqueta, Vazio } from '@/components/ui';
import { hojeEmBrasilia } from '@/lib/painel/datas';
import type { DadosNumero } from '@/lib/numero/tipos';
import {
  faixasDegrau,
  medidor24h,
  medidorHoje,
  medidorMes,
  relatorioOrdenado,
  seloQualidade,
  ultimosDias,
} from '@/lib/numero/tela';
import { ROTULOS_QUALIDADE } from '@/lib/protecoes/qualidade';
import { SecaoAquecimento, SinaisDoNumero } from './aquecimento';
import { Medidor } from './medidor';
import { PerfilWhatsApp } from './perfil-whatsapp';
import estilos from './numero.module.css';

const DESCRICAO_NUMERO =
  'Qualidade amarela pausa as campanhas sozinha; vermelha para tudo até você agir. O painel confere a qualidade ao abrir esta aba e antes de cada envio.';

function formatarDiaCompleto(data: string): string {
  return data.split('-').reverse().join('/');
}

export default function PaginaNumero() {
  const [dados, setDados] = useState<DadosNumero | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    try {
      const resposta = await fetch('/api/numero');
      const corpo = (await resposta.json().catch(() => ({}))) as DadosNumero & { erros?: string[] };
      if (!resposta.ok) {
        setErro(corpo.erros?.[0] ?? 'Não foi possível carregar o Número.');
        return;
      }
      setDados(corpo);
      setErro(null);
    } catch {
      setErro('Não foi possível falar com o servidor.');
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
        descricao={DESCRICAO_NUMERO}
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

  return (
    <>
      <div className="metrics" style={{ marginBottom: 18 }}>
        <Medidor rotulo="Hoje" medida={medidorHoje(dados.enviadosHoje, degrau)} />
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
            className={`${estilos.aviso} ${estilos.lista}`}
          >
            {dados.avisos.map((aviso) => (
              <li key={aviso}>{aviso}</li>
            ))}
          </ul>
        ) : null}

        <section className="perfil-block" aria-labelledby="titulo-qualidade">
          <h2 id="titulo-qualidade">Qualidade</h2>
          <p>
            Qualidade do Número: <strong>{qualidade}</strong>
            {dados.limiteTier ? ` · limite da Meta: ${dados.limiteTier}` : ''}
          </p>
          {dados.campanhasComAviso.length > 0 ? (
            <ul role="alert" aria-label="Campanhas pausadas ou paradas" className={estilos.lista}>
              {dados.campanhasComAviso.map((campanha) => (
                <li key={campanha.id}>
                  {campanha.nome} ({campanha.status}): {campanha.aviso ?? 'pausada à mão.'}
                </li>
              ))}
            </ul>
          ) : (
            <p>Nenhuma campanha pausada ou parada.</p>
          )}
        </section>

        <section className={`perfil-block ${estilos.secao}`} aria-labelledby="titulo-limite">
          <h2 id="titulo-limite">Limite de 24 horas</h2>
          <p>
            Empresas diferentes nas últimas 24 horas: {dados.enviados24h} de {dados.limite24h}. A
            fila nunca passa desse limite; o que sobra sai na rodada seguinte.
          </p>
        </section>

        <section className={`perfil-block ${estilos.secao}`} aria-labelledby="titulo-uso">
          <h2 id="titulo-uso">Uso da Kapso</h2>
          <p role={dados.uso && dados.uso.nivel !== 'ok' ? 'alert' : undefined}>
            {dados.uso ? dados.uso.mensagem : 'Uso da Kapso no mês: não lido.'}
          </p>
        </section>

        <div className={`perfil-block ${estilos.secao}`}>
          <SinaisDoNumero sinais={dados.aquecimento.sinais} />
          <SecaoAquecimento aquecimento={dados.aquecimento} aoMudar={aoMudar} />
        </div>
      </div>
    </>
  );
}
