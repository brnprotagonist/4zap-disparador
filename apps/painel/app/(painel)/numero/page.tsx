'use client';

import { useEffect, useState } from 'react';
import {
  ITENS_CHECKLIST_PERFIL,
  itensFaltando,
  perfilCompleto,
  type ChecklistPerfil,
} from '@/lib/protecoes/perfil';
import { ROTULOS_QUALIDADE, type Qualidade } from '@/lib/protecoes/qualidade';
import type { LinhaRelatorioDiario } from '@/lib/protecoes/relatorio-diario';
import type { AvaliacaoUsoKapso } from '@/lib/protecoes/uso-kapso';

interface ModeloNumero {
  nome: string;
  qualidade: Qualidade;
  status: string;
  categoria: string;
}

interface DadosNumero {
  qualidadeNumero: Qualidade;
  limiteTier: string | null;
  modelos: ModeloNumero[];
  usoKapso: AvaliacaoUsoKapso & { simulado: boolean };
  perfil: ChecklistPerfil;
  distintas24h: number;
  limite24h: number;
  restante24h: number;
  relatorioDiario: LinhaRelatorioDiario[];
}

export default function PaginaNumero() {
  const [dados, setDados] = useState<DadosNumero | null>(null);
  const [erroCarregar, setErroCarregar] = useState<string | null>(null);
  const [perfil, setPerfil] = useState<ChecklistPerfil | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroSalvar, setErroSalvar] = useState<string | null>(null);

  async function carregar() {
    try {
      const resposta = await fetch('/api/numero');
      const corpo = (await resposta.json()) as DadosNumero & { erros?: string[] };
      if (!resposta.ok) {
        setErroCarregar(corpo.erros?.[0] ?? 'Não foi possível carregar a aba Número.');
        return;
      }
      setDados(corpo);
      setPerfil(corpo.perfil);
      setErroCarregar(null);
    } catch {
      setErroCarregar('Não foi possível falar com o servidor.');
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  async function salvarPerfil() {
    if (!perfil) return;
    setSalvando(true);
    setErroSalvar(null);
    try {
      const resposta = await fetch('/api/numero', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(perfil),
      });
      const corpo = (await resposta.json()) as { perfil?: ChecklistPerfil; erros?: string[] };
      if (!resposta.ok || !corpo.perfil) {
        setErroSalvar(corpo.erros?.[0] ?? 'Não foi possível salvar o checklist do perfil.');
        return;
      }
      setPerfil(corpo.perfil);
    } catch {
      setErroSalvar('Não foi possível falar com o servidor. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  if (erroCarregar && !dados) {
    return (
      <>
        <h1>Número</h1>
        <p role="alert">{erroCarregar}</p>
      </>
    );
  }

  const qualidade = dados?.qualidadeNumero ?? 'desconhecida';
  const uso = dados?.usoKapso ?? null;
  const faltando = perfil ? itensFaltando(perfil) : [];

  return (
    <>
      <h1>Número</h1>
      <p>
        Qualidade do Número e dos Modelos, limite da Meta de 250 empresas diferentes em 24 horas,
        uso da Kapso no mês, perfil completo e relatório diário. Campanha com qualidade amarela é
        pausada sozinha; com vermelha, ela para e nenhuma mensagem sai até você retomar.
      </p>

      <section aria-label="Qualidade do número">
        <h2>Qualidade do Número</h2>
        <p>
          Qualidade: {ROTULOS_QUALIDADE[qualidade]}
          {dados?.limiteTier ? ` · limite da Meta: ${dados.limiteTier}` : ''}
        </p>
        {qualidade === 'amarela' ? (
          <p role="alert">
            Atenção: qualidade amarela pausa as campanhas sozinhas. Confira antes de retomar
            qualquer campanha.
          </p>
        ) : null}
        {qualidade === 'vermelha' ? (
          <p role="alert">
            Atenção: qualidade vermelha para as campanhas. Nenhuma mensagem sai até você conferir e
            retomar a campanha na aba Campanhas.
          </p>
        ) : null}
        {qualidade === 'desconhecida' ? (
          <p>Qualidade desconhecida: nenhuma leitura da Meta agora (modo sandbox ou sem rede).</p>
        ) : null}
      </section>

      <section aria-label="Qualidade dos modelos">
        <h2>Qualidade dos Modelos</h2>
        {!dados || dados.modelos.length === 0 ? (
          <p>Nenhum modelo guardado ainda.</p>
        ) : (
          <ul>
            {dados.modelos.map((modelo) => (
              <li key={modelo.nome}>
                {modelo.nome} — qualidade: {ROTULOS_QUALIDADE[modelo.qualidade]} · status:{' '}
                {modelo.status} · categoria: {modelo.categoria}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Limite de 24 horas">
        <h2>Limite da Meta em 24 horas</h2>
        <p>
          Empresas diferentes nas últimas 24 horas: {dados?.distintas24h ?? 0} de{' '}
          {dados?.limite24h ?? 250} (restam {dados?.restante24h ?? 250}). A fila nunca passa desse
          limite: o que passa do restante espera a próxima rodada.
        </p>
        {dados && dados.restante24h === 0 ? (
          <p role="alert">
            Atenção: o limite de 250 empresas diferentes em 24 horas foi atingido. Nenhuma empresa
            nova recebe mensagem até a janela de 24 horas liberar vagas.
          </p>
        ) : null}
      </section>

      <section aria-label="Uso da Kapso no mês">
        <h2>Uso da Kapso no mês</h2>
        {uso ? (
          <>
            <p>
              {uso.mensagensFaturaveis} de {uso.limite} mensagens ({Math.round(uso.percentual)}%)
              {uso.simulado ? ' — modo sandbox: nenhuma leitura real foi feita' : ''}.
            </p>
            {uso.nivel !== 'ok' ? <p role="alert">{uso.mensagem}</p> : null}
          </>
        ) : (
          <p>Não foi possível ler o uso da Kapso agora.</p>
        )}
      </section>

      <section aria-label="Perfil completo">
        <h2>Perfil completo</h2>
        <p>
          Confira no app WhatsApp Business e marque o que já está preenchido: logo, descrição,
          horário, endereço e site.
        </p>
        {perfil ? (
          <>
            <fieldset>
              <legend>Checklist do perfil</legend>
              {ITENS_CHECKLIST_PERFIL.map((item) => (
                <p key={item.chave}>
                  <label>
                    <input
                      type="checkbox"
                      checked={perfil[item.chave]}
                      onChange={(e) =>
                        setPerfil((atual) =>
                          atual ? { ...atual, [item.chave]: e.target.checked } : atual,
                        )
                      }
                    />{' '}
                    {item.rotulo}
                  </label>
                </p>
              ))}
            </fieldset>
            {perfilCompleto(perfil) ? (
              <p>Perfil completo: todos os itens conferidos.</p>
            ) : (
              <p>Faltando no perfil: {faltando.join(', ')}.</p>
            )}
            {erroSalvar ? <p role="alert">{erroSalvar}</p> : null}
            <button type="button" onClick={() => void salvarPerfil()} disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar checklist do perfil'}
            </button>
          </>
        ) : (
          <p>Carregando o checklist do perfil…</p>
        )}
      </section>

      <section aria-label="Relatório diário">
        <h2>Relatório diário</h2>
        {!dados || dados.relatorioDiario.length === 0 ? (
          <>
            <p>Nenhum envio, resposta ou saída nos últimos 30 dias.</p>
            <table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Entregues</th>
                  <th>Lidas</th>
                  <th>Respostas</th>
                  <th>Saídas</th>
                  <th>Qualidade</th>
                </tr>
              </thead>
              <tbody />
            </table>
          </>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Entregues</th>
                <th>Lidas</th>
                <th>Respostas</th>
                <th>Saídas</th>
                <th>Qualidade</th>
              </tr>
            </thead>
            <tbody>
              {dados.relatorioDiario.map((linha) => (
                <tr key={linha.data}>
                  <td>{linha.data}</td>
                  <td>{linha.entregues}</td>
                  <td>{linha.lidas}</td>
                  <td>{linha.respostas}</td>
                  <td>{linha.saidas}</td>
                  <td>{ROTULOS_QUALIDADE[linha.qualidade]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
