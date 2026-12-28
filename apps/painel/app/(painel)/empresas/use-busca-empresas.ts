'use client';

import { useCallback, useEffect, useState } from 'react';
import { textoParaFiltrosDeBusca } from '@/lib/empresas/filtros-formulario';
import {
  acumularEmpresas,
  lerFiltrosDaFrase,
  lerListaSalva,
  lerResultadoBusca,
  lerUsoCnpja,
  resumoDoFiltro,
  type EmpresaResultado,
  type ListaSalva,
  type UsoCnpjaUi,
} from '@/lib/empresas/respostas';
import { pedirJson } from '@/lib/painel/pedir-json';
import { plural } from '@/lib/painel/plural';

const ERRO_HTTP = (status: number) => `HTTP ${status}`;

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
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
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
  const [carregandoMais, setCarregandoMais] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const carregarUso = useCallback(async () => {
    try {
      const dados = await pedirJson('/api/empresas/uso', undefined, { erroPadrao: ERRO_HTTP });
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
    setNextCursor(undefined);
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
    setCarregandoMais(false);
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
      const dados = await pedirJson('/api/empresas/frase', { frase }, { erroPadrao: ERRO_HTTP });
      const { campos, custoIa: custo } = lerFiltrosDaFrase(dados);
      setCnaesTexto(campos.cnaesTexto);
      setCidadesTexto(campos.cidadesTexto);
      setUfsTexto(campos.ufsTexto);
      if (campos.situacoes.length > 0) setSituacoes(campos.situacoes);
      setNextCursor(undefined);
      if (custo !== undefined) setCustoIa(custo);
      setMensagem(
        'Filtros sugeridos abaixo. Confira e edite antes de buscar. MEI fica fora da busca.',
      );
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
    setNextCursor(undefined);
    const { cnaes, cidades, ufs } = textoParaFiltrosDeBusca({
      cnaesTexto,
      cidadesTexto,
      ufsTexto,
    });
    setBuscando(true);
    try {
      const dados = await pedirJson(
        '/api/empresas/buscar',
        {
          cnaes,
          cidades,
          ufs,
          situacoes,
          limite,
          somenteCelular,
        },
        { erroPadrao: ERRO_HTTP },
      );
      const resultado = lerResultadoBusca(dados);
      setResultados(resultado.empresas);
      setTotal(resultado.total);
      setNextCursor(resultado.nextCursor);
      if (resultado.uso) setUso(resultado.uso);
      setResumoFiltro(resumoDoFiltro(frase, { cnaesTexto, cidadesTexto }));
      setMensagem(
        `${plural(resultado.empresas.length, 'empresa encontrada', 'empresas encontradas')} de ${String(resultado.total)} no total.`,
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

  async function carregarMais(): Promise<void> {
    if (buscando || carregandoMais || nextCursor === undefined) return;
    setErro('');
    setMensagem('');
    const cursor = nextCursor;
    const { cnaes, cidades, ufs } = textoParaFiltrosDeBusca({
      cnaesTexto,
      cidadesTexto,
      ufsTexto,
    });
    setCarregandoMais(true);
    try {
      const dados = await pedirJson(
        '/api/empresas/buscar',
        {
          cnaes,
          cidades,
          ufs,
          situacoes,
          limite,
          somenteCelular,
          cursor,
        },
        { erroPadrao: ERRO_HTTP },
      );
      const resultado = lerResultadoBusca(dados);
      const combinadas = acumularEmpresas(resultados, resultado.empresas);
      setResultados(combinadas);
      setTotal(resultado.total);
      setNextCursor(resultado.nextCursor);
      if (resultado.uso) setUso(resultado.uso);
      setMensagem(
        `${plural(combinadas.length, 'empresa encontrada', 'empresas encontradas')} de ${String(resultado.total)} no total.`,
      );
      void carregarUso();
    } catch (erroPedido) {
      setErro(
        erroPedido instanceof Error
          ? erroPedido.message
          : 'Não foi possível carregar mais empresas.',
      );
    } finally {
      setCarregandoMais(false);
    }
  }

  function limparCursor() {
    setNextCursor(undefined);
  }

  function comLimpezaDeCursor<T>(definir: (valor: T) => void) {
    return (valor: T) => {
      definir(valor);
      setNextCursor(undefined);
    };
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
      const dados = await pedirJson(
        '/api/empresas/salvar',
        {
          nomeLista,
          empresas: resultados,
        },
        { erroPadrao: ERRO_HTTP },
      );
      const lista = lerListaSalva(dados, nomeLista, resultados.length);
      setMensagem(
        `Lista "${lista.nome}" salva com ${plural(lista.quantidade, 'empresa', 'empresas')}.`,
      );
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
    setNextCursor(undefined);
  }

  return {
    frase,
    setFrase: comLimpezaDeCursor(setFrase),
    cnaesTexto,
    setCnaesTexto: comLimpezaDeCursor(setCnaesTexto),
    cidadesTexto,
    setCidadesTexto: comLimpezaDeCursor(setCidadesTexto),
    ufsTexto,
    setUfsTexto: comLimpezaDeCursor(setUfsTexto),
    situacoes,
    limite,
    setLimite: comLimpezaDeCursor(setLimite),
    somenteCelular,
    setSomenteCelular: comLimpezaDeCursor(setSomenteCelular),
    resultados,
    total,
    nextCursor,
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
    carregandoMais,
    salvando,
    converterFrase,
    buscar,
    carregarMais,
    limparCursor,
    salvar,
    alternarSituacao,
  };
}
