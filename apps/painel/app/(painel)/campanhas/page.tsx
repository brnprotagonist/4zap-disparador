'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { calcularCustoPrevisto, formatarReais, LIMITE_REGRAS } from '@/lib/campanhas/custo';
import { RITMO_PADRAO } from '@/lib/campanhas/validacao';
import { avisoDoDegrau, type ResumoAquecimento } from '@/lib/aquecimento/trajetoria';
import { avaliarUsoKapsoMes } from '@/lib/protecoes/uso-kapso';
import {
  ROTULOS_STATUS_CAMPANHA,
  ROTULOS_STATUS_ENVIO,
  type CampanhaGuardada,
  type EnvioGuardado,
  type OpcaoLista,
  type OpcaoModelo,
  type UsoKapsoMes,
} from '@/lib/campanhas/tipos';

interface DadosIniciais {
  listas: OpcaoLista[];
  modelos: OpcaoModelo[];
  campanhas: CampanhaGuardada[];
  usoKapsoMes: UsoKapsoMes | null;
}

const EXPLICACAO_BALAO_SEM_MODELO =
  'sem modelo aprovado próprio — este balão ainda não pode ser enviado';

export default function PaginaCampanhas() {
  const [dados, setDados] = useState<DadosIniciais | null>(null);
  const [erroCarregar, setErroCarregar] = useState<string | null>(null);
  const [nome, setNome] = useState('');
  const [listaId, setListaId] = useState('');
  const [modeloId, setModeloId] = useState('');
  const [baloesExtras, setBaloesExtras] = useState<number[]>([]);
  const [quantidade, setQuantidade] = useState(250);
  const [dias, setDias] = useState<number>(RITMO_PADRAO.dias);
  const [empresasPorDia, setEmpresasPorDia] = useState<number>(RITMO_PADRAO.empresasPorDia);
  const [erros, setErros] = useState<string[]>([]);
  const [criando, setCriando] = useState(false);
  const [enviosPorCampanha, setEnviosPorCampanha] = useState<Record<string, EnvioGuardado[]>>({});
  const [aquecimento, setAquecimento] = useState<{ resumo: ResumoAquecimento | null } | null>(null);

  async function carregarAquecimento() {
    try {
      const resposta = await fetch('/api/numero/aquecimento');
      if (!resposta.ok) return;
      setAquecimento((await resposta.json()) as { resumo: ResumoAquecimento | null });
    } catch {
      setAquecimento(null);
    }
  }

  async function carregar() {
    try {
      const resposta = await fetch('/api/campanhas');
      const corpo = (await resposta.json()) as DadosIniciais & { erros?: string[] };
      if (!resposta.ok) {
        setErroCarregar(corpo.erros?.[0] ?? 'Não foi possível carregar as campanhas.');
        return;
      }
      setDados({
        listas: corpo.listas ?? [],
        modelos: corpo.modelos ?? [],
        campanhas: corpo.campanhas ?? [],
        usoKapsoMes: corpo.usoKapsoMes ?? null,
      });
      setErroCarregar(null);
    } catch {
      setErroCarregar('Não foi possível falar com o servidor.');
    }
  }

  useEffect(() => {
    void carregar();
    void carregarAquecimento();
  }, []);

  const modeloEscolhido = useMemo(
    () => dados?.modelos.find((modelo) => modelo.id === modeloId),
    [dados, modeloId],
  );

  const aprovados = modeloEscolhido?.baloesAprovados ?? [1];
  const baloesEscolhidos = [1, ...baloesExtras.filter((b) => aprovados.includes(b))];
  const custo = modeloEscolhido
    ? calcularCustoPrevisto({
        categoria: modeloEscolhido.categoria,
        quantidade: Math.min(Math.max(quantidade, 0), LIMITE_REGRAS),
        baloes: baloesEscolhidos.length,
      })
    : null;

  async function aoEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setErros([]);
    setCriando(true);
    try {
      const resposta = await fetch('/api/campanhas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: nome.trim(),
          listaId,
          modeloId,
          baloes: baloesEscolhidos,
          quantidade,
          dias,
          empresasPorDia,
        }),
      });
      const corpo = (await resposta.json()) as { erros?: string[] };
      if (!resposta.ok) {
        setErros(corpo.erros ?? ['Não foi possível criar a campanha.']);
        return;
      }
      await carregar();
    } catch {
      setErros(['Não foi possível falar com o servidor. Tente de novo.']);
    } finally {
      setCriando(false);
    }
  }

  async function mudarCampanha(campanhaId: string, acao: 'pausar' | 'retomar' | 'cancelar') {
    setErros([]);
    try {
      const resposta = await fetch(`/api/campanhas/${campanhaId}/acoes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao }),
      });
      const corpo = (await resposta.json()) as { erros?: string[] };
      if (!resposta.ok) {
        setErros(corpo.erros ?? ['Não foi possível mudar a campanha.']);
        return;
      }
      await carregar();
      setEnviosPorCampanha((atuais) => {
        const copia = { ...atuais };
        delete copia[campanhaId];
        return copia;
      });
    } catch {
      setErros(['Não foi possível falar com o servidor. Tente de novo.']);
    }
  }

  async function resolverIncertoDoEnvio(
    campanhaId: string,
    envioId: string,
    resultado: 'saiu' | 'nao_saiu',
  ) {
    setErros([]);
    try {
      const resposta = await fetch(`/api/campanhas/envios/${envioId}/resolver`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resultado }),
      });
      if (!resposta.ok) {
        const corpo = (await resposta.json()) as { erros?: string[] };
        setErros(corpo.erros ?? ['Não foi possível resolver o envio.']);
      }
      await Promise.all([verEnvios(campanhaId), carregar()]);
    } catch {
      setErros(['Não foi possível falar com o servidor. Tente de novo.']);
    }
  }

  async function verEnvios(campanhaId: string) {
    try {
      const resposta = await fetch(`/api/campanhas/${campanhaId}`);
      const corpo = (await resposta.json()) as { envios?: EnvioGuardado[]; erros?: string[] };
      if (!resposta.ok || !corpo.envios) {
        setErros(corpo.erros ?? ['Não foi possível listar os envios.']);
        return;
      }
      setEnviosPorCampanha((atuais) => ({
        ...atuais,
        [campanhaId]: corpo.envios as EnvioGuardado[],
      }));
    } catch {
      setErros(['Não foi possível falar com o servidor. Tente de novo.']);
    }
  }

  if (erroCarregar && !dados) {
    return (
      <>
        <h1>Campanhas</h1>
        <p role="alert">{erroCarregar}</p>
      </>
    );
  }

  const uso = dados?.usoKapsoMes ?? null;
  const avaliacaoUso = uso ? avaliarUsoKapsoMes(uso) : null;

  return (
    <>
      <h1>Campanhas</h1>
      <p>
        Escolha a lista, o modelo, os balões e a quantidade (até {LIMITE_REGRAS} empresas por
        rodada). O ritmo divide a rodada em dias, de segunda a sexta, das 9h às 17h (horário de
        Brasília), espalhado ao longo do dia. Antes de confirmar, confira o custo previsto e o uso
        da Kapso no mês.
      </p>

      <form onSubmit={aoEnviar}>
        <p>
          <label htmlFor="nome-campanha">Nome da campanha (opcional)</label>{' '}
          <input id="nome-campanha" value={nome} onChange={(e) => setNome(e.target.value)} />
        </p>

        <p>
          <label htmlFor="lista-campanha">Lista</label>{' '}
          <select
            id="lista-campanha"
            value={listaId}
            onChange={(e) => setListaId(e.target.value)}
            required
          >
            <option value="">Escolha uma lista…</option>
            {(dados?.listas ?? []).map((lista) => (
              <option key={lista.id} value={lista.id}>
                {lista.nome} ({lista.quantidadeEmpresas} empresa(s))
              </option>
            ))}
          </select>
        </p>

        <p>
          <label htmlFor="modelo-campanha">Modelo</label>{' '}
          <select
            id="modelo-campanha"
            value={modeloId}
            onChange={(e) => {
              setModeloId(e.target.value);
              setBaloesExtras([]);
            }}
            required
          >
            <option value="">Escolha um modelo…</option>
            {(dados?.modelos ?? []).map((modelo) => (
              <option key={modelo.id} value={modelo.id}>
                {modelo.nome} — {modelo.categoria} (status: {modelo.status})
              </option>
            ))}
          </select>
        </p>

        <fieldset>
          <legend>Balões</legend>
          <p>
            <label>
              <input type="checkbox" checked disabled readOnly /> 1º balão (o modelo aprovado —
              sempre enviado)
            </label>
          </p>
          {([2, 3] as const).map((balao) => {
            const aprovado = aprovados.includes(balao);
            return (
              <p key={balao}>
                <label>
                  <input
                    type="checkbox"
                    disabled={!aprovado}
                    checked={baloesExtras.includes(balao)}
                    onChange={(e) =>
                      setBaloesExtras((atuais) =>
                        e.target.checked ? [...atuais, balao] : atuais.filter((b) => b !== balao),
                      )
                    }
                  />{' '}
                  {balao}º balão {!aprovado ? `— ${EXPLICACAO_BALAO_SEM_MODELO}` : ''}
                </label>
              </p>
            );
          })}
          {!modeloEscolhido ? <p>Escolha o modelo para ver quais balões podem sair.</p> : null}
        </fieldset>

        <p>
          <label htmlFor="quantidade-campanha">Quantidade de empresas (máx. {LIMITE_REGRAS})</label>{' '}
          <input
            id="quantidade-campanha"
            type="number"
            min={1}
            max={LIMITE_REGRAS}
            value={quantidade}
            onChange={(e) => {
              const valor = Number(e.target.value);
              setQuantidade(valor);
              if (dias >= 1) setEmpresasPorDia(Math.ceil(valor / dias));
            }}
          />
        </p>

        <p>
          <label htmlFor="dias-campanha">Ritmo — em quantos dias</label>{' '}
          <input
            id="dias-campanha"
            type="number"
            min={1}
            value={dias}
            onChange={(e) => {
              const valor = Number(e.target.value);
              setDias(valor);
              if (valor >= 1) setEmpresasPorDia(Math.ceil(quantidade / valor));
            }}
          />{' '}
          <label htmlFor="por-dia-campanha">Empresas por dia</label>{' '}
          <input
            id="por-dia-campanha"
            type="number"
            min={1}
            value={empresasPorDia}
            onChange={(e) => setEmpresasPorDia(Number(e.target.value))}
          />{' '}
          <span>
            (padrão: {RITMO_PADRAO.dias} dias, cerca de {RITMO_PADRAO.empresasPorDia} por dia; envio
            só de segunda a sexta, das 9h às 17h, espalhado)
          </span>
        </p>
        {aquecimento && avisoDoDegrau(empresasPorDia, aquecimento.resumo) ? (
          <p role="alert" aria-label="Aviso do aquecimento">
            {avisoDoDegrau(empresasPorDia, aquecimento.resumo)}
          </p>
        ) : null}

        <section aria-label="Custo previsto">
          <h2>Custo previsto</h2>
          {custo && modeloEscolhido ? (
            <p>
              {custo.categoria === 'marketing' ? 'Marketing' : 'Utilidade'}: cerca de{' '}
              {formatarReais(custo.custoPorBalaoCentavos)} por balão entregue × {custo.quantidade}{' '}
              empresa(s) × {custo.baloes} balão(ões) ={' '}
              <strong>{formatarReais(custo.totalCentavos)}</strong> previstos (
              {custo.mensagensPrevistas} mensagens).
            </p>
          ) : (
            <p>Escolha o modelo para ver o custo previsto antes de confirmar.</p>
          )}
          <p role={avaliacaoUso && avaliacaoUso.nivel !== 'ok' ? 'alert' : undefined}>
            {uso && avaliacaoUso
              ? `${avaliacaoUso.mensagem}${
                  uso.simulado ? ' (modo sandbox: nenhuma leitura real foi feita)' : ''
                }`
              : 'Uso da Kapso no mês: não foi possível ler agora.'}
          </p>
        </section>

        {erros.length > 0 ? (
          <ul role="alert">
            {erros.map((erro) => (
              <li key={erro}>{erro}</li>
            ))}
          </ul>
        ) : null}

        <button type="submit" disabled={criando || avaliacaoUso?.podeConfirmar === false}>
          {criando ? 'Criando…' : 'Criar campanha'}
        </button>
      </form>

      <section aria-label="Campanhas criadas">
        <h2>Campanhas criadas</h2>
        {!dados || dados.campanhas.length === 0 ? (
          <p>Nenhuma campanha criada ainda.</p>
        ) : (
          <ul>
            {dados.campanhas.map((campanha) => {
              const envios = enviosPorCampanha[campanha.id];
              const resumo = Object.entries(campanha.enviosPorStatus)
                .map(
                  ([status, total]) =>
                    `${ROTULOS_STATUS_ENVIO[status as keyof typeof ROTULOS_STATUS_ENVIO]}: ${total}`,
                )
                .join(' · ');
              return (
                <li key={campanha.id}>
                  <strong>{campanha.nome}</strong> — modelo {campanha.nomeModelo} (
                  {campanha.categoria}), {campanha.quantidade} empresa(s) em {campanha.dias} dia(s)
                  a {campanha.empresasPorDia}/dia, balões {campanha.baloes.join(', ')} — status:{' '}
                  {ROTULOS_STATUS_CAMPANHA[campanha.status]}
                  {resumo ? ` · ${resumo}` : ''}
                  {campanha.status === 'pausada' || campanha.status === 'parada' ? (
                    <span role="alert">
                      {' '}
                      — atenção: campanha {campanha.status}.{' '}
                      {campanha.avisoPausa ??
                        'Pausas automáticas acontecem com qualidade amarela ou limite da Meta (erros 131048/131049).'}
                    </span>
                  ) : null}
                  <p>
                    {campanha.status === 'ativa' ? (
                      <button
                        type="button"
                        onClick={() => void mudarCampanha(campanha.id, 'pausar')}
                      >
                        Pausar campanha
                      </button>
                    ) : null}{' '}
                    {campanha.status === 'pausada' || campanha.status === 'parada' ? (
                      <button
                        type="button"
                        onClick={() => void mudarCampanha(campanha.id, 'retomar')}
                      >
                        Retomar campanha
                      </button>
                    ) : null}{' '}
                    {campanha.status !== 'cancelada' ? (
                      <button
                        type="button"
                        onClick={() => void mudarCampanha(campanha.id, 'cancelar')}
                      >
                        Cancelar campanha
                      </button>
                    ) : null}{' '}
                    <button type="button" onClick={() => void verEnvios(campanha.id)}>
                      Ver envios de {campanha.nome}
                    </button>
                  </p>
                  {envios ? (
                    <table>
                      <thead>
                        <tr>
                          <th>Empresa</th>
                          <th>Telefone</th>
                          <th>Agendado para</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {envios.map((envio) => (
                          <tr key={envio.id}>
                            <td>{envio.razaoSocial}</td>
                            <td>{envio.telefoneE164}</td>
                            <td>{new Date(envio.agendadoPara).toLocaleString('pt-BR')}</td>
                            <td>
                              {ROTULOS_STATUS_ENVIO[envio.status]}
                              {envio.status === 'incerto' ? (
                                <>
                                  {' '}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void resolverIncertoDoEnvio(campanha.id, envio.id, 'saiu')
                                    }
                                  >
                                    Saiu
                                  </button>{' '}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void resolverIncertoDoEnvio(campanha.id, envio.id, 'nao_saiu')
                                    }
                                  >
                                    Não saiu
                                  </button>
                                </>
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
