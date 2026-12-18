/**
 * Canal de WhatsApp do 4zap (@4zap/whatsapp).
 *
 * Único ponto que fala com a Kapso. Quem usa o painel importa daqui
 * a interface `CanalWhatsApp` e os tipos próprios; nenhum tipo da
 * Kapso ou da Meta sai deste pacote.
 */

export type {
  BalaoModelo,
  CanalWhatsApp,
  CategoriaModelo,
  InfoModelo,
  InfoNumero,
  ModoCanal,
  NovoModelo,
  Qualidade,
  ResultadoEnvio,
  StatusEnvio,
  StatusModelo,
  UsoPeriodo,
} from './canal.js';
export {
  CODIGOS_ERRO_MAPEADOS,
  ErroAssinaturaWebhookInvalida,
  ErroCanalWhatsApp,
  ErroDestinoBloqueadoNoSandbox,
  ErroEnvioIncerto,
  ErroEnvioLivreForaDoSandbox,
  ErroLimiteDeEnvios,
  ErroLimiteMarketingPorPessoa,
  ErroModeloDesativado,
  ErroModeloPausado,
  ErroNumeroSemWhatsApp,
  ErroParouDeReceberMarketing,
  criarErroDoCodigo,
  mapearCodigoErro,
} from './erros.js';
export type { CodigoErroMapeado, InfoErroMapeado } from './erros.js';
export {
  LojaIdempotenciaMemoria,
  type LojaIdempotencia,
  type RegistroEnvio,
} from './idempotencia.js';
export {
  CanalKapso,
  configuracaoKapsoDeAmbiente,
  criarCanalKapso,
  lerModoCanal,
  type ConfiguracaoKapso,
  type FuncaoFetch,
} from './kapso.js';
export {
  lerEventosWebhookKapso,
  verificarAssinaturaWebhookKapso,
  type ErroMensagemWebhook,
  type EventoWebhook,
} from './webhook.js';
