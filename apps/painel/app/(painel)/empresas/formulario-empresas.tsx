'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  filtrosDaFraseParaTexto,
  textoParaFiltrosDeBusca,
} from '@/lib/empresas/filtros-formulario';

interface EmpresaResultado {
  cnpj: string;
  razaoSocial: string;
  atividadeCodigo: string;
  atividadeDescricao: string;
  cidade: string;
  uf: string;
  situacaoCodigo: string;
  situacao: string;
  celular?: string;
  ehMei: boolean | null;
}

interface UsoCnpjaUi {
  requisicoes: number;
  consultasCacheEstimadas: number;
  limiteRequisicoesPorSegundo: number;
  cotaCacheMensalPlanoFree: number;
  cotaTempoRealMensalPlanoFree: number;
  saldoOficial: string;
}

const ROTULOS_SITUACAO: Record<string, string> = {
  ativa: 'Ativa',
  suspensa: 'Suspensa',
  inapta: 'Inapta',
  baixada: 'Baixada',
  nula: 'Nula',
  desconhecida: 'Desconhecida',
};

async function pedirJson(url: string, corpo?: unknown): Promise<Record<string, unknown>> {
  const resposta = await fetch(url, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
  });
  const dados = (await resposta.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resposta.ok) {
    throw new Error(typeof dados.erro === 'string' ? dados.erro : `HTTP ${resposta.status}`);
  }
  return dados;
}

export default function FormularioEmpresas() {
  const [frase, setFrase] = useState('');
  const [cnaesTexto, setCnaesTexto] = useState('');
  const [cidadesTexto, setCidadesTexto] = useState('');
  const [ufsTexto, setUfsTexto] = useState('');
  const [situacoes, setSituacoes] = useState<string[]>(['ativa']);
  const [limite, setLimite] = useState(50);
  const [somenteCelular, setSomenteCelular] = useState(true);
  const [resultados, setResultados] = useState<EmpresaResultado[]>([]);
  const [total, setTotal] = useState(0);
  const [nomeLista, setNomeLista] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [custoIa, setCustoIa] = useState<number | undefined>(undefined);
  const [uso, setUso] = useState<UsoCnpjaUi | undefined>(undefined);
  const [ocupado, setOcupado] = useState(false);

  const carregarUso = useCallback(async () => {
    try {
      const dados = await pedirJson('/api/empresas/uso');
      if (typeof dados.uso === 'object' && dados.uso !== null) {
        setUso(dados.uso as UsoCnpjaUi);
      }
    } catch {
      // O uso é informativo; a página segue sem ele.
    }
  }, []);

  useEffect(() => {
    void carregarUso();
  }, [carregarUso]);

  async function converterFrase() {
    setOcupado(true);
    setMensagem('');
    try {
      const dados = await pedirJson('/api/empresas/frase', { frase });
      const campos = filtrosDaFraseParaTexto(dados.filtros);
      setCnaesTexto(campos.cnaesTexto);
      setCidadesTexto(campos.cidadesTexto);
      setUfsTexto(campos.ufsTexto);
      if (campos.situacoes.length > 0) {
        setSituacoes(campos.situacoes);
      }
      if (typeof dados.custoEstimadoUsd === 'number') setCustoIa(dados.custoEstimadoUsd);
      setMensagem('Filtros sugeridos abaixo. Confira e edite antes de buscar.');
    } catch (erro) {
      setMensagem(erro instanceof Error ? erro.message : 'Não foi possível converter a frase.');
    } finally {
      setOcupado(false);
    }
  }

  async function buscar() {
    setOcupado(true);
    setMensagem('');
    try {
      const { cnaes, cidades, ufs } = textoParaFiltrosDeBusca({
        cnaesTexto,
        cidadesTexto,
        ufsTexto,
      });
      const dados = await pedirJson('/api/empresas/buscar', {
        cnaes,
        cidades,
        ufs,
        situacoes,
        limite,
        somenteCelular,
      });
      const empresas = Array.isArray(dados.empresas) ? (dados.empresas as EmpresaResultado[]) : [];
      setResultados(empresas);
      setTotal(typeof dados.total === 'number' ? dados.total : empresas.length);
      if (typeof dados.uso === 'object' && dados.uso !== null) {
        setUso(dados.uso as UsoCnpjaUi);
      }
      setMensagem(
        `${empresas.length} empresa(s) encontrada(s) de ${String(dados.total ?? empresas.length)} no total.`,
      );
      void carregarUso();
    } catch (erro) {
      setMensagem(erro instanceof Error ? erro.message : 'Não foi possível buscar empresas.');
    } finally {
      setOcupado(false);
    }
  }

  async function salvar() {
    setOcupado(true);
    setMensagem('');
    try {
      const dados = await pedirJson('/api/empresas/salvar', {
        nomeLista,
        empresas: resultados,
      });
      setMensagem(
        `Lista "${String(dados.nome ?? nomeLista)}" salva com ${String(dados.quantidade ?? resultados.length)} empresa(s).`,
      );
    } catch (erro) {
      setMensagem(erro instanceof Error ? erro.message : 'Não foi possível salvar a lista.');
    } finally {
      setOcupado(false);
    }
  }

  function alternarSituacao(situacao: string, marcada: boolean) {
    setSituacoes((atuais) =>
      marcada ? [...atuais, situacao] : atuais.filter((item) => item !== situacao),
    );
  }

  return (
    <div>
      <section aria-label="Uso do CNPJá">
        <h2>Uso do CNPJá</h2>
        {uso ? (
          <p>
            Nesta sessão: {uso.requisicoes} requisição(ões), ~{uso.consultasCacheEstimadas}{' '}
            consulta(s) em cache estimadas. Limites do plano grátis:{' '}
            {uso.limiteRequisicoesPorSegundo} requisições/segundo, {uso.cotaCacheMensalPlanoFree}{' '}
            consultas em cache e {uso.cotaTempoRealMensalPlanoFree} em tempo real por mês.{' '}
            {uso.saldoOficial}
          </p>
        ) : (
          <p>Carregando o uso…</p>
        )}
      </section>

      <section>
        <label htmlFor="frase-publico">Descreva o público numa frase</label>
        <input
          id="frase-publico"
          value={frase}
          onChange={(evento) => setFrase(evento.target.value)}
          placeholder="Ex.: padarias em São Paulo e Campinas"
        />
        <button type="button" onClick={() => void converterFrase()} disabled={ocupado}>
          Converter frase em filtros
        </button>
        {custoIa !== undefined ? (
          <p>Custo estimado desta conversão: US$ {custoIa.toFixed(6)}</p>
        ) : null}
      </section>

      <section aria-label="Filtros da busca">
        <h2>Filtros — confira e edite antes de buscar</h2>
        <label htmlFor="filtro-cnaes">Atividades (CNAE, um por linha)</label>
        <textarea
          id="filtro-cnaes"
          value={cnaesTexto}
          onChange={(evento) => setCnaesTexto(evento.target.value)}
          rows={4}
        />
        <label htmlFor="filtro-cidades">Cidades (uma por linha, nome;UF)</label>
        <textarea
          id="filtro-cidades"
          value={cidadesTexto}
          onChange={(evento) => setCidadesTexto(evento.target.value)}
          rows={3}
        />
        <label htmlFor="filtro-ufs">UFs (separadas por vírgula)</label>
        <input
          id="filtro-ufs"
          value={ufsTexto}
          onChange={(evento) => setUfsTexto(evento.target.value)}
        />
        <fieldset>
          <legend>Situação</legend>
          {Object.keys(ROTULOS_SITUACAO)
            .filter((situacao) => situacao !== 'desconhecida')
            .map((situacao) => (
              <label key={situacao}>
                <input
                  type="checkbox"
                  checked={situacoes.includes(situacao)}
                  onChange={(evento) => alternarSituacao(situacao, evento.target.checked)}
                />{' '}
                {ROTULOS_SITUACAO[situacao]}
              </label>
            ))}
        </fieldset>
        <label htmlFor="filtro-limite">Quantidade máxima</label>
        <input
          id="filtro-limite"
          type="number"
          min={1}
          max={250}
          value={limite}
          onChange={(evento) => setLimite(Number(evento.target.value))}
        />
        <label>
          <input
            type="checkbox"
            checked={somenteCelular}
            onChange={(evento) => setSomenteCelular(evento.target.checked)}
          />{' '}
          Só empresas com celular
        </label>
        <button type="button" onClick={() => void buscar()} disabled={ocupado}>
          Buscar empresas
        </button>
      </section>

      {mensagem ? <p role="status">{mensagem}</p> : null}

      {resultados.length > 0 ? (
        <section aria-label="Resultados">
          <h2>
            Resultados ({resultados.length} de {total})
          </h2>
          <table>
            <thead>
              <tr>
                <th>Razão social</th>
                <th>Atividade</th>
                <th>Cidade</th>
                <th>Situação</th>
                <th>Celular</th>
                <th>MEI</th>
              </tr>
            </thead>
            <tbody>
              {resultados.map((empresa) => (
                <tr key={empresa.cnpj}>
                  <td>{empresa.razaoSocial}</td>
                  <td>
                    {empresa.atividadeCodigo} — {empresa.atividadeDescricao}
                  </td>
                  <td>
                    {empresa.cidade}/{empresa.uf}
                  </td>
                  <td>{ROTULOS_SITUACAO[empresa.situacao] ?? empresa.situacao}</td>
                  <td>{empresa.celular ?? '—'}</td>
                  <td>{empresa.ehMei === null ? 'não checado' : empresa.ehMei ? 'sim' : 'não'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <label htmlFor="nome-lista">Nome da lista</label>
          <input
            id="nome-lista"
            value={nomeLista}
            onChange={(evento) => setNomeLista(evento.target.value)}
            placeholder="Ex.: Padarias SP outubro"
          />
          <button type="button" onClick={() => void salvar()} disabled={ocupado}>
            Salvar resultados na lista
          </button>
        </section>
      ) : null}
    </div>
  );
}
