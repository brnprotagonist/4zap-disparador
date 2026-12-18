'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { analisarCsv, ROTULOS_MOTIVO_RECUSA_CSV } from '@/lib/listas/csv';
import type { EmpresaDoCsv, LinhaRecusadaCsv } from '@/lib/listas/csv';

interface ListaResumoUi {
  id: string;
  nome: string;
  quantidadeEmpresas: number;
}

interface RemocaoPorRegra {
  regra: string;
  rotulo: string;
  quantidade: number;
}

interface PreviaLimpaUi {
  listaId: string;
  totalNaLista: number;
  limpas: Array<{ cnpj: string; razaoSocial: string; celular?: string | null }>;
  removidasPorRegra: RemocaoPorRegra[];
  meiNaoChecado: number;
}

interface NaoAceitouUi {
  id: string;
  telefoneE164: string;
  motivo: string;
}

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

export default function FormularioListas() {
  const [textoCsv, setTextoCsv] = useState('');
  const [nomeLista, setNomeLista] = useState('');
  const [listas, setListas] = useState<ListaResumoUi[]>([]);
  const [mensagem, setMensagem] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [previaLimpa, setPreviaLimpa] = useState<PreviaLimpaUi | undefined>(undefined);
  const [nomeListaLimpa, setNomeListaLimpa] = useState('');
  const [telefoneNaoAceitou, setTelefoneNaoAceitou] = useState('');
  const [motivoNaoAceitou, setMotivoNaoAceitou] = useState('');
  const [naoAceitou, setNaoAceitou] = useState<NaoAceitouUi[]>([]);

  const analise = useMemo(() => {
    if (textoCsv.trim().length === 0) return undefined;
    try {
      return analisarCsv(textoCsv);
    } catch {
      return undefined;
    }
  }, [textoCsv]);

  const carregarListas = useCallback(async () => {
    try {
      const dados = await pedirJson('/api/listas');
      if (Array.isArray(dados.listas)) setListas(dados.listas as ListaResumoUi[]);
    } catch {
      // A página segue sem a relação de listas.
    }
  }, []);

  const carregarNaoAceitou = useCallback(async () => {
    try {
      const dados = await pedirJson('/api/listas/nao-aceitou');
      if (Array.isArray(dados.naoAceitou)) setNaoAceitou(dados.naoAceitou as NaoAceitouUi[]);
    } catch {
      // A página segue sem a relação de "não aceitou contato".
    }
  }, []);

  useEffect(() => {
    void carregarListas();
    void carregarNaoAceitou();
  }, [carregarListas, carregarNaoAceitou]);

  async function aoEscolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    setTextoCsv(await arquivo.text());
  }

  async function importar() {
    setOcupado(true);
    setMensagem('');
    try {
      const dados = await pedirJson('/api/listas/importar', { nomeLista, textoCsv });
      setMensagem(
        `Lista "${String(dados.nomeLista ?? nomeLista)}" importada com ${String(dados.quantidadeImportada ?? analise?.aceitas.length ?? 0)} empresa(s).`,
      );
      void carregarListas();
    } catch (erro) {
      setMensagem(erro instanceof Error ? erro.message : 'Não foi possível importar a planilha.');
    } finally {
      setOcupado(false);
    }
  }

  async function verListaLimpa(listaId: string) {
    setOcupado(true);
    setMensagem('');
    try {
      const dados = await pedirJson('/api/listas/lista-limpa', { listaId });
      setPreviaLimpa(dados as unknown as PreviaLimpaUi);
    } catch (erro) {
      setMensagem(erro instanceof Error ? erro.message : 'Não foi possível montar a lista limpa.');
    } finally {
      setOcupado(false);
    }
  }

  async function salvarLimpa() {
    if (!previaLimpa) return;
    setOcupado(true);
    setMensagem('');
    try {
      await pedirJson('/api/listas/salvar-lista-limpa', {
        listaId: previaLimpa.listaId,
        nomeLista: nomeListaLimpa,
      });
      setMensagem(`Lista limpa "${nomeListaLimpa}" salva.`);
      void carregarListas();
    } catch (erro) {
      setMensagem(erro instanceof Error ? erro.message : 'Não foi possível salvar a lista limpa.');
    } finally {
      setOcupado(false);
    }
  }

  async function adicionarNaoAceitou() {
    setOcupado(true);
    setMensagem('');
    try {
      await pedirJson('/api/listas/nao-aceitou', {
        telefone: telefoneNaoAceitou,
        motivo: motivoNaoAceitou,
      });
      setMensagem('Telefone adicionado a "não aceitou contato". Nenhuma mensagem foi enviada.');
      setTelefoneNaoAceitou('');
      setMotivoNaoAceitou('');
      void carregarNaoAceitou();
    } catch (erro) {
      setMensagem(
        erro instanceof Error
          ? erro.message
          : 'Não foi possível adicionar a "não aceitou contato".',
      );
    } finally {
      setOcupado(false);
    }
  }

  const aceitas: EmpresaDoCsv[] = analise?.aceitas ?? [];
  const recusadas: LinhaRecusadaCsv[] = analise?.recusadas ?? [];

  return (
    <div>
      <section aria-label="Importar planilha CSV">
        <h2>Importar planilha CSV</h2>
        <p>
          Colunas: cnpj, razao_social, celular (e, se quiser, nome_fantasia, cidade, uf, situacao,
          mei). O telefone é normalizado para E.164 e só celular é aceito.
        </p>
        <label htmlFor="planilha-csv">Planilha CSV</label>
        <input
          id="planilha-csv"
          type="file"
          accept=".csv,text/csv"
          onChange={(evento) => void aoEscolherArquivo(evento.target.files?.[0])}
        />
        <label htmlFor="texto-planilha">Texto da planilha CSV</label>
        <textarea
          id="texto-planilha"
          value={textoCsv}
          onChange={(evento) => setTextoCsv(evento.target.value)}
          rows={6}
          placeholder={'cnpj,razao_social,celular\n11222333000181,Empresa Exemplo,(11) 98765-4321'}
        />
      </section>

      {analise ? (
        <section aria-label="Prévia da planilha">
          <h2>Prévia da planilha</h2>
          <p>
            {analise.totalLinhas} linha(s): {aceitas.length} aceita(s), {recusadas.length}{' '}
            recusada(s).
          </p>
          {aceitas.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th>Razão social</th>
                  <th>CNPJ</th>
                  <th>Celular</th>
                  <th>Cidade</th>
                </tr>
              </thead>
              <tbody>
                {aceitas.slice(0, 10).map((empresa) => (
                  <tr key={empresa.cnpj}>
                    <td>{empresa.razaoSocial}</td>
                    <td>{empresa.cnpj}</td>
                    <td>{empresa.celular}</td>
                    <td>{empresa.cidade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          {recusadas.length > 0 ? (
            <>
              <h3>Linhas recusadas</h3>
              <table>
                <thead>
                  <tr>
                    <th>Linha</th>
                    <th>Motivo</th>
                    <th>Conteúdo</th>
                  </tr>
                </thead>
                <tbody>
                  {recusadas.map((recusada: LinhaRecusadaCsv) => (
                    <tr key={`${recusada.linha}-${recusada.motivo}`}>
                      <td>{recusada.linha}</td>
                      <td>{ROTULOS_MOTIVO_RECUSA_CSV[recusada.motivo]}</td>
                      <td>{recusada.conteudo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
          <label htmlFor="nome-lista-importada">Nome da lista</label>
          <input
            id="nome-lista-importada"
            value={nomeLista}
            onChange={(evento) => setNomeLista(evento.target.value)}
            placeholder="Ex.: Padarias SP outubro"
          />
          <button
            type="button"
            onClick={() => void importar()}
            disabled={ocupado || aceitas.length === 0 || nomeLista.trim().length === 0}
          >
            Importar planilha
          </button>
        </section>
      ) : null}

      {mensagem ? <p role="status">{mensagem}</p> : null}

      <section aria-label="Minhas listas">
        <h2>Minhas listas</h2>
        {listas.length > 0 ? (
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Empresas</th>
                <th>Lista limpa</th>
              </tr>
            </thead>
            <tbody>
              {listas.map((lista) => (
                <tr key={lista.id}>
                  <td>{lista.nome}</td>
                  <td>{lista.quantidadeEmpresas}</td>
                  <td>
                    <button
                      type="button"
                      aria-label={`Ver lista limpa de ${lista.nome}`}
                      onClick={() => void verListaLimpa(lista.id)}
                      disabled={ocupado}
                    >
                      Ver lista limpa
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>Nenhuma lista ainda.</p>
        )}
      </section>

      {previaLimpa ? (
        <section aria-label="Lista limpa">
          <h2>Lista limpa</h2>
          <p>
            {previaLimpa.limpas.length} empresa(s) na lista limpa de {previaLimpa.totalNaLista}.
          </p>
          <h3>Removidas por regra</h3>
          <table>
            <thead>
              <tr>
                <th>Regra</th>
                <th>Removidas</th>
              </tr>
            </thead>
            <tbody>
              {previaLimpa.removidasPorRegra.map((remocao) => (
                <tr key={remocao.regra}>
                  <td>{remocao.rotulo}</td>
                  <td>{remocao.quantidade}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {previaLimpa.meiNaoChecado > 0 ? (
            <p>
              {previaLimpa.meiNaoChecado} empresa(s) da lista limpa sem MEI checado: a origem não
              trouxe natureza jurídica nem SIMEI. Elas seguem na lista.
            </p>
          ) : null}
          {previaLimpa.limpas.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th>Razão social</th>
                  <th>CNPJ</th>
                  <th>Celular</th>
                </tr>
              </thead>
              <tbody>
                {previaLimpa.limpas.slice(0, 10).map((empresa) => (
                  <tr key={empresa.cnpj}>
                    <td>{empresa.razaoSocial}</td>
                    <td>{empresa.cnpj}</td>
                    <td>{empresa.celular ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
          <label htmlFor="nome-lista-limpa">Nome da lista limpa</label>
          <input
            id="nome-lista-limpa"
            value={nomeListaLimpa}
            onChange={(evento) => setNomeListaLimpa(evento.target.value)}
            placeholder="Ex.: Padarias SP outubro (limpa)"
          />
          <button
            type="button"
            onClick={() => void salvarLimpa()}
            disabled={ocupado || nomeListaLimpa.trim().length === 0}
          >
            Salvar lista limpa
          </button>
        </section>
      ) : null}

      <section aria-label="Não aceitou contato">
        <h2>Não aceitou contato</h2>
        <p>
          Quem está aqui nunca mais entra numa campanha. A entrada é silenciosa: nenhuma mensagem é
          enviada para a pessoa.
        </p>
        <label htmlFor="celular-nao-aceitou">Celular em não aceitou contato</label>
        <input
          id="celular-nao-aceitou"
          value={telefoneNaoAceitou}
          onChange={(evento) => setTelefoneNaoAceitou(evento.target.value)}
          placeholder="(11) 98765-4321"
        />
        <label htmlFor="motivo-nao-aceitou">Motivo</label>
        <input
          id="motivo-nao-aceitou"
          value={motivoNaoAceitou}
          onChange={(evento) => setMotivoNaoAceitou(evento.target.value)}
          placeholder="Ex.: respondeu sair"
        />
        <button
          type="button"
          onClick={() => void adicionarNaoAceitou()}
          disabled={ocupado || telefoneNaoAceitou.trim().length === 0}
        >
          Adicionar a não aceitou contato
        </button>
        {naoAceitou.length > 0 ? (
          <table>
            <thead>
              <tr>
                <th>Telefone</th>
                <th>Motivo</th>
              </tr>
            </thead>
            <tbody>
              {naoAceitou.map((linha) => (
                <tr key={linha.id}>
                  <td>{linha.telefoneE164}</td>
                  <td>{linha.motivo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>Ninguém em &quot;não aceitou contato&quot; ainda.</p>
        )}
      </section>
    </div>
  );
}
