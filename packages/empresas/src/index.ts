/**
 * Busca de empresas do 4zap (@4zap/empresas).
 *
 * Único ponto que fala com o CNPJá e com a IA que converte a frase do
 * público em filtros. Expõe os tipos próprios (vocabulário de
 * CONTEXT.md: Empresa, Busca de empresas); nenhum tipo do CNPJá sai
 * daqui.
 */

export {
  ClienteCnpja,
  CODIGO_SITUACAO_CNPJA,
  COTA_CACHE_MENSAL_PLANO_FREE,
  COTA_TEMPO_REAL_MENSAL_PLANO_FREE,
  LIMITE_REQUISICOES_POR_SEGUNDO_PLANO_FREE,
  SITUACAO_DO_CODIGO_CNPJA,
  configuracaoCnpjaDeAmbiente,
  criarClienteCnpja,
  ehCursorCnpjaValido,
  type ConfiguracaoCnpja,
  type EmpresaEncontrada,
  type FiltrosBuscaEmpresas,
  type FuncaoFetch,
  type ResultadoBuscaEmpresas,
  type SituacaoEmpresa,
  type UsoCnpja,
} from './cnpja.js';
export {
  cnaeOficialExiste,
  cnaesForaDaTabela,
  corrigirCnaeSugerido,
  corrigirCnaesSugeridos,
  descricaoCnaeOficial,
  type CnaeComDescricao,
} from './cnae-oficial.js';
export { CNAES_OFICIAIS } from './cnaes-oficiais.js';
export { ErroCnpja, ErroCotaCnpjaEsgotada, ErroEmpresas, ErroIaFiltros } from './erros.js';
export {
  BASE_URL_IA_FILTROS,
  ClienteIaFiltros,
  MAX_TOKENS_SAIDA_IA_FILTROS,
  MODELO_IA_FILTROS,
  PRECO_ENTRADA_POR_MILHAO_USD,
  PRECO_SAIDA_POR_MILHAO_USD,
  TETO_CUSTO_CHAMADA_USD,
  UFS_BRASIL,
  configuracaoIaDeAmbiente,
  criarClienteIaFiltros,
  estimarCustoChamadaUsd,
  extrairJsonDaRespostaIa,
  validarFiltrosDaFrase,
  type CidadeSugerida,
  type CnaeSugerido,
  type ConfiguracaoIaFiltros,
  type FiltrosDaFrase,
  type ResultadoConversaoFrase,
} from './ia-filtros.js';
export { meiDoRegistroCnpja, nomeIndicaMei, NATUREZA_EMPRESARIO_INDIVIDUAL } from './mei.js';
export {
  normalizarTelefoneBrasil,
  primeiroCelularE164,
  type TelefoneNormalizado,
} from './telefone.js';
