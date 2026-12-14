'use client';

import { useEffect, useState } from 'react';
import type { DadosNumero } from '@/lib/numero/tipos';
import {
  ITENS_CHECKLIST_PERFIL,
  itensFaltando,
  perfilCompleto,
  type ChecklistPerfil,
} from '@/lib/protecoes/perfil';
import { ROTULOS_QUALIDADE } from '@/lib/protecoes/qualidade';
import { SecaoAquecimento, SinaisDoNumero } from './aquecimento';

export default function PaginaNumero() {
  const [dados, setDados] = useState<DadosNumero | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [perfil, setPerfil] = useState<ChecklistPerfil | null>(null);
  const [mensagemPerfil, setMensagemPerfil] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function carregar() {
    try {
      const resposta = await fetch('/api/numero');
      const corpo = (await resposta.json()) as DadosNumero & { erros?: string[] };
      if (!resposta.ok) {
        setErro(corpo.erros?.[0] ?? 'Não foi possível carregar o Número.');
        return;
      }
      setDados(corpo);
      setPerfil(corpo.perfil);
      setErro(null);
    } catch {
      setErro('Não foi possível falar com o servidor.');
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  async function salvarPerfil() {
    if (!perfil) return;
    setSalvando(true);
    try {
      const resposta = await fetch('/api/numero/perfil', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(perfil),
      });
      const corpo = (await resposta.json()) as { erros?: string[] };
      setMensagemPerfil(
        resposta.ok ? 'Checklist salvo.' : (corpo.erros?.[0] ?? 'Não foi possível salvar.'),
      );
    } catch {
      setMensagemPerfil('Não foi possível falar com o servidor.');
    } finally {
      setSalvando(false);
    }
  }

  if (erro) {
    return (
      <>
        <h1>Número</h1>
        <p role="alert">{erro}</p>
      </>
    );
  }
  if (!dados || !perfil) {
    return (
      <>
        <h1>Número</h1>
        <p>Carregando…</p>
      </>
    );
  }

  const faltando = itensFaltando(perfil);

  return (
    <>
      <h1>Número</h1>
      <p>
        Qualidade amarela pausa as campanhas sozinha; vermelha para tudo até você agir. O painel
        confere a qualidade ao abrir esta aba e antes de cada envio.
      </p>

      {dados.avisos.length > 0 ? (
        <ul role="alert" aria-label="Avisos do Número">
          {dados.avisos.map((aviso) => (
            <li key={aviso}>{aviso}</li>
          ))}
        </ul>
      ) : null}

      <SinaisDoNumero sinais={dados.aquecimento.sinais} />

      <SecaoAquecimento aquecimento={dados.aquecimento} aoMudar={() => void carregar()} />

      <section aria-labelledby="titulo-qualidade">
        <h2 id="titulo-qualidade">Qualidade</h2>
        <p>
          Qualidade do Número:{' '}
          <strong>
            {dados.qualidadeNumero ? ROTULOS_QUALIDADE[dados.qualidadeNumero] : 'não lida'}
          </strong>
          {dados.limiteTier ? ` · limite da Meta: ${dados.limiteTier}` : ''}
        </p>
        {dados.campanhasComAviso.length > 0 ? (
          <ul role="alert" aria-label="Campanhas pausadas ou paradas">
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

      <section aria-labelledby="titulo-limite">
        <h2 id="titulo-limite">Limite de 24 horas</h2>
        <p>
          Empresas diferentes nas últimas 24 horas: {dados.enviados24h} de {dados.limite24h}. A fila
          nunca passa desse limite; o que sobra sai na rodada seguinte.
        </p>
      </section>

      <section aria-labelledby="titulo-uso">
        <h2 id="titulo-uso">Uso da Kapso</h2>
        <p role={dados.uso && dados.uso.nivel !== 'ok' ? 'alert' : undefined}>
          {dados.uso ? dados.uso.mensagem : 'Uso da Kapso no mês: não lido.'}
        </p>
      </section>

      <section aria-labelledby="titulo-perfil">
        <h2 id="titulo-perfil">Perfil completo</h2>
        <p>
          Confira no app WhatsApp Business e marque o que já está preenchido.{' '}
          {perfilCompleto(perfil) ? 'Perfil completo.' : `Falta: ${faltando.join(', ')}.`}
        </p>
        <fieldset>
          <legend>Checklist do perfil</legend>
          {ITENS_CHECKLIST_PERFIL.map((item) => (
            <label key={item.chave}>
              <input
                type="checkbox"
                checked={perfil[item.chave]}
                onChange={(evento) => {
                  setPerfil({ ...perfil, [item.chave]: evento.target.checked });
                  setMensagemPerfil(null);
                }}
              />{' '}
              {item.rotulo}
            </label>
          ))}
        </fieldset>
        <button type="button" disabled={salvando} onClick={() => void salvarPerfil()}>
          {salvando ? 'Salvando…' : 'Salvar checklist'}
        </button>
        {mensagemPerfil ? <p role="status">{mensagemPerfil}</p> : null}
      </section>

      <section aria-labelledby="titulo-relatorio">
        <h2 id="titulo-relatorio">Relatório diário</h2>
        {dados.relatorio.length === 0 ? (
          <p>Nenhum envio nos últimos 14 dias.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Dia</th>
                <th>Entregues</th>
                <th>Lidas</th>
                <th>Respostas</th>
                <th>Saídas</th>
                <th>Qualidade</th>
              </tr>
            </thead>
            <tbody>
              {dados.relatorio.map((linha) => (
                <tr key={linha.data}>
                  <td>{linha.data.split('-').reverse().join('/')}</td>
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
