'use client';

import { useCallback, useEffect, useState } from 'react';
import { textoParaFiltrosDeBusca } from '@/lib/empresas/filtros-formulario';
import {
  lerFiltrosDaFrase,
  lerListaSalva,
  lerResultadoBusca,
  lerUsoCnpja,
  resumoDoFiltro,
  type EmpresaResultado,
  type ListaSalva,
  type UsoCnpjaUi,
} from '@/lib/empresas/respostas';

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

/**
 * Estado e pedidos da Busca de empresas (antes em formulario-empresas.tsx).
 * A conversão da frase e a busca ficam separadas para a pessoa conferir e
 * editar CNAEs e cidades entre uma e outra.
 */
export function useBuscaEmpresas(aberto: boolean) {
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
  const [erro, setErro] = useState('');
  const [erroFrase, setErroFrase] = useState('');
  const [erroLista, setErroLista] = useState('');
  const [resumoFiltro, setResumoFiltro] = useState('');
  const [custoIa, setCustoIa] = useState<number | undefined>(undefined);
  const [uso, setUso] = useState<UsoCnpjaUi | undefined>(undefined);
  const [convertendo, setConvertendo] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const carregarUso = useCallback(async () => {
    try {
      const dados = await pedirJson('/api/empresas/uso');
      const usoLido = lerUsoCnpja(dados.uso);
      if (usoLido) setUso(usoLido);
    } catch {
      // O uso é informativo; o modal segue sem ele.
    }
  }, []);

  useEffect(() => {
    if (!aberto) return;
    setFrase('');
    setCnaesTexto('');
    setCidadesTexto('');
    setUfsTexto('');
    setSituacoes(['ativa']);
    setLimite(50);
    setSomenteCelular(true);
    setResultados([]);
    setTotal(0);
    setNomeLista('');
    setMensagem('');
    setErro('');
    setErroFrase('');
    setErroLista('');
    setResumoFiltro('');
    setCustoIa(undefined);
    setUso(undefined);
    setConvertendo(false);
    setBuscando(false);
    setSalvando(false);
    void carregarUso();
  }, [aberto, carregarUso]);

  async function converterFrase(): Promise<boolean> {
    if (convertendo) return false;
    setErro('');
    setErroFrase('');
    setMensagem('');
    if (frase.trim().length === 0) {
      setErroFrase('Diga o ramo e a cidade.');
      return false;
    }
    setConvertendo(true);
    try {
      const dados = await pedirJson('/api/empresas/frase', { frase });
      const { campos, custoIa: custo } = lerFiltrosDaFrase(dados);
      setCnaesTexto(campos.cnaesTexto);
      setCidadesTexto(campos.cidadesTexto);
      setUfsTexto(campos.ufsTexto);
      if (campos.situacoes.length > 0) setSituacoes(campos.situacoes);
      if (custo !== undefined) setCustoIa(custo);
      setMensagem('Filtros sugeridos abaixo. Confira e edite antes de buscar.');
      return true;
    } catch (erroPedido) {
      setErro(
        erroPedido instanceof Error ? erroPedido.message : 'Não foi possível converter a frase.',
      );
      return false;
    } finally {
      setConvertendo(false);
    }
  }

  async function buscar(): Promise<boolean> {
    if (buscando) return false;
    setErro('');
    setMensagem('');
    const { cnaes, cidades, ufs } = textoParaFiltrosDeBusca({
      cnaesTexto,
      cidadesTexto,
      ufsTexto,
    });
    setBuscando(true);
    try {
      const dados = await pedirJson('/api/empresas/buscar', {
        cnaes,
        cidades,
        ufs,
        situacoes,
        limite,
        somenteCelular,
      });
      const resultado = lerResultadoBusca(dados);
      setResultados(resultado.empresas);
      setTotal(resultado.total);
      if (resultado.uso) setUso(resultado.uso);
      setResumoFiltro(resumoDoFiltro(frase, { cnaesTexto, cidadesTexto }));
      setMensagem(
        `${resultado.empresas.length} empresa(s) encontrada(s) de ${String(resultado.total)} no total.`,
      );
      void carregarUso();
      return true;
    } catch (erroPedido) {
      setErro(
        erroPedido instanceof Error ? erroPedido.message : 'Não foi possível buscar empresas.',
      );
      return false;
    } finally {
      setBuscando(false);
    }
  }

  async function salvar(): Promise<ListaSalva | undefined> {
    if (salvando) return undefined;
    setErro('');
    setErroLista('');
    setMensagem('');
    if (nomeLista.trim().length === 0) {
      setErroLista('Dê um nome para a lista.');
      return undefined;
    }
    if (resultados.length === 0) {
      setErro('Nenhuma empresa válida para salvar.');
      return undefined;
    }
    setSalvando(true);
    try {
      const dados = await pedirJson('/api/empresas/salvar', {
        nomeLista,
        empresas: resultados,
      });
      const lista = lerListaSalva(dados, nomeLista, resultados.length);
      setMensagem(`Lista "${lista.nome}" salva com ${String(lista.quantidade)} empresa(s).`);
      return lista;
    } catch (erroPedido) {
      setErro(
        erroPedido instanceof Error ? erroPedido.message : 'Não foi possível salvar a lista.',
      );
      return undefined;
    } finally {
      setSalvando(false);
    }
  }

  function alternarSituacao(situacao: string, marcada: boolean) {
    setSituacoes((atuais) =>
      marcada
        ? atuais.includes(situacao)
          ? atuais
          : [...atuais, situacao]
        : atuais.filter((item) => item !== situacao),
    );
  }

  return {
    frase,
    setFrase,
    cnaesTexto,
    setCnaesTexto,
    cidadesTexto,
    setCidadesTexto,
    ufsTexto,
    setUfsTexto,
    situacoes,
    limite,
    setLimite,
    somenteCelular,
    setSomenteCelular,
    resultados,
    total,
    nomeLista,
    setNomeLista,
    mensagem,
    erro,
    erroFrase,
    erroLista,
    resumoFiltro,
    custoIa,
    uso,
    convertendo,
    buscando,
    salvando,
    converterFrase,
    buscar,
    salvar,
    alternarSituacao,
  };
}
