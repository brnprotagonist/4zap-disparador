/**
 * Processamento dos eventos do webhook da Kapso (tarefa #9).
 *
 * Cada evento convertido pelo leitor do pacote @4zap/whatsapp conta
 * como concluído só depois que todos os efeitos deram certo: a chave do
 * evento é gravada no fim. Se um efeito falha, a rota responde 500, a
 * Kapso entrega de novo e a nova entrega aplica o que faltou (todo
 * efeito é idempotente). Evento já concluído volta como duplicado sem
 * mudar nada e sem chamar a IA. A chave vem só do corpo assinado. Os
 * status do Envio só andam para a frente (enviada -> entregue -> lida
 * -> respondida; falhou é terminal). Um Envio `incerto` (falha ambígua
 * depois do POST, sem id externo) casa pelo telefone e se reconcilia
 * pelo primeiro status que a Meta mandar. O id da mensagem só é gravado
 * pelo telefone quando há exatamente um Envio candidato em todas as Contas
 * (a checagem fica em servidor.ts).
 *
 * Regras dos erros mapeados (ver packages/whatsapp/src/erros.ts):
 * - 131050: o contato entra em "não aceitou contato" (silencioso);
 * - 131026: o número sai da lista (não tem WhatsApp);
 * - 131048 e 131049: a Campanha pausa e o painel mostra o aviso.
 *
 * Uma mensagem recebida grava uma Resposta (caixa de leitura), marca o
 * Envio casado como respondida e passa pela IA barata: rótulo de saída
 * ("sair", "parar", "não tenho interesse") põe o contato em
 * "não aceitou contato" sem nenhuma mensagem de volta.
 *
 * Este módulo não fala com banco nem rede: quem chama injeta as
 * dependências (ver servidor.ts). Os tipos vêm do pacote WhatsApp.
 */

import { normalizarTelefoneBrasil } from '@4zap/empresas';
import type { EventoWebhook, StatusEnvio } from '@4zap/whatsapp';
import {
  ehRotuloOptOut,
  type ResultadoClassificacao,
  type RotuloResposta,
} from '../respostas/classificador';

/** Status do Envio no banco (tabela envios da migração 0005). */
export type StatusEnvioBanco =
  | 'na_fila'
  | 'enviando'
  | 'incerto'
  | 'enviada'
  | 'entregue'
  | 'lida'
  | 'respondida'
  | 'falhou'
  | 'cancelada';

/** Status de um Envio que ainda pode receber status ou resposta da Meta. */
export const STATUS_EM_CONVERSA: readonly StatusEnvioBanco[] = [
  'enviando',
  'incerto',
  'enviada',
  'entregue',
  'lida',
];

/** Linha do Envio casado com o evento, já com a Conta resolvida. */
export interface EnvioDoWebhook {
  id: string;
  contaId: string;
  campanhaId: string;
  empresaId: string | null;
  telefoneE164: string;
  razaoSocial: string;
  status: StatusEnvioBanco;
  enviadoEm: string | null;
  /** Id da mensagem na Meta; null enquanto o Envio só casou pelo telefone. */
  idMensagemExterno: string | null;
}

/** Resposta a gravar na caixa de entrada (sem enviar nada de volta). */
export interface RespostaDoWebhook {
  contaId: string;
  envioId: string | null;
  campanhaId: string | null;
  empresaId: string | null;
  telefoneE164: string;
  razaoSocial: string;
  texto: string;
  tipoMensagem: string;
  idMensagemExterno: string;
  classificacao: RotuloResposta | null;
  custoIaUsd: number | null;
  recebidaEm: string;
}

/** Efeitos que o processamento pode pedir a quem chama. */
export interface DependenciasWebhook {
  /** Verdadeiro quando o evento já foi concluído por outra entrega. */
  eventoConcluido(chaveEvento: string): Promise<boolean>;
  /**
   * Marca o evento como concluído, depois de todos os efeitos. Chave já
   * gravada (entrega concorrente) também é sucesso.
   */
  registrarEvento(entrada: {
    chaveEvento: string;
    contaId: string | null;
    nomeEvento: string;
    tipo: string;
    idMensagem: string;
    statusNovo: string | null;
    codigoErro: number | null;
    detalhe: string;
  }): Promise<void>;
  buscarEnvioPorMensagem(idMensagem: string): Promise<EnvioDoWebhook | null>;
  buscarEnvioPorTelefone(telefoneE164: string): Promise<EnvioDoWebhook | null>;
  /** Conta única do sistema (primeira versão), ou null se houver várias. */
  contaUnica(): Promise<string | null>;
  /**
   * `enviadoEm` não nulo preenche enviado_em (o Envio ainda não tinha);
   * `idMensagemExterno` não nulo grava o id externo (reconciliação pelo
   * telefone: o Envio ainda não tinha).
   */
  atualizarStatusEnvio(
    envio: EnvioDoWebhook,
    novoStatus: StatusEnvioBanco,
    ultimoErro: string | null,
    enviadoEm: string | null,
    idMensagemExterno: string | null,
  ): Promise<void>;
  adicionarNaoAceitou(contaId: string, telefoneE164: string, motivo: string): Promise<void>;
  removerNumeroDasListas(contaId: string, telefoneE164: string): Promise<void>;
  pausarCampanha(
    contaId: string,
    campanhaId: string,
    codigoErro: number,
    aviso: string,
  ): Promise<void>;
  salvarResposta(resposta: RespostaDoWebhook): Promise<void>;
  classificar(texto: string): Promise<ResultadoClassificacao>;
}

export interface ResumoEventoWebhook {
  duplicado: boolean;
  ignorado: boolean;
  statusAtualizado: string | null;
  codigoErroAplicado: number | null;
  respostaSalva: boolean;
  entrouNaoAceitou: boolean;
  numeroSaiuDaLista: boolean;
  campanhaPausada: boolean;
}

const ORDEM_STATUS: Readonly<Record<StatusEnvioBanco, number>> = {
  na_fila: 0,
  enviando: 1,
  incerto: 1,
  enviada: 2,
  entregue: 3,
  lida: 4,
  respondida: 5,
  falhou: 6,
  cancelada: 6,
};

/**
 * Só anda para a frente: falhou/cancelada são terminais, respondida é o
 * topo da conversa e falhou só entra de quem ainda não terminou nem
 * respondeu.
 */
export function podeMoverStatus(atual: StatusEnvioBanco, novo: StatusEnvioBanco): boolean {
  if (atual === 'falhou' || atual === 'cancelada') return false;
  if (novo === 'falhou') return atual !== 'respondida';
  if (atual === 'respondida') return false;
  return ORDEM_STATUS[novo] > ORDEM_STATUS[atual];
}

/** Status atuais a partir dos quais o Envio pode ir para `novo`. */
export function statusDeOndePodeMover(novo: StatusEnvioBanco): StatusEnvioBanco[] {
  return (Object.keys(ORDEM_STATUS) as StatusEnvioBanco[]).filter((atual) =>
    podeMoverStatus(atual, novo),
  );
}

const STATUS_DE_QUEM_SAIU: ReadonlySet<StatusEnvioBanco> = new Set([
  'enviada',
  'entregue',
  'lida',
  'respondida',
]);

/** Instante a gravar em enviado_em: só se a mensagem saiu e ainda não tinha. */
export function enviadoEmAoMover(
  envio: EnvioDoWebhook,
  novo: StatusEnvioBanco,
  agora: Date,
): string | null {
  return envio.enviadoEm === null && STATUS_DE_QUEM_SAIU.has(novo) ? agora.toISOString() : null;
}

/** Id externo a gravar: o do evento, só se o Envio ainda não tinha um. */
export function idExternoAGravar(envio: EnvioDoWebhook, idMensagem: string): string | null {
  return envio.idMensagemExterno === null && idMensagem.length > 0 ? idMensagem : null;
}

/** Status próprio do canal virado status do banco. */
export function statusBancoDe(status: StatusEnvio): StatusEnvioBanco {
  switch (status) {
    case 'enviado':
      return 'enviada';
    case 'entregue':
      return 'entregue';
    case 'lido':
      return 'lida';
    case 'falhou':
    case 'naoEnviado':
      return 'falhou';
  }
}

/**
 * Chave estável do evento: repetição da mesma entrega cai aqui. Usa só
 * campos do corpo assinado (id da mensagem, status, código de erro),
 * nunca o nome do evento, que vem num cabeçalho fora da assinatura.
 */
export function chaveDoEvento(evento: EventoWebhook): string | null {
  switch (evento.tipo) {
    case 'mensagemRecebida':
      return evento.idMensagem.length > 0 ? `recebida:${evento.idMensagem}` : null;
    case 'statusMensagem': {
      const codigo = evento.erro?.codigo;
      return `status:${evento.idMensagem}:${evento.status}${codigo !== undefined ? `:${codigo}` : ''}`;
    }
    case 'erroMensagem': {
      const codigo = evento.erro.codigo;
      return `erro:${evento.idMensagem}${codigo !== undefined ? `:${codigo}` : ''}`;
    }
    case 'desconhecido':
      return null;
  }
}

function telefoneE164De(bruto: string | undefined): string | null {
  if (bruto === undefined) return null;
  const normalizado = normalizarTelefoneBrasil(bruto);
  if (normalizado?.ehCelular) return normalizado.e164;
  const digitos = bruto.replace(/\D/g, '');
  return digitos.length > 0 ? `+${digitos}` : null;
}

function textoDoErro(evento: {
  erro: { codigo?: number; titulo?: string; mensagem?: string };
}): string {
  const partes = [
    evento.erro.codigo !== undefined ? `Erro ${evento.erro.codigo}` : 'Falha no envio',
    evento.erro.titulo,
    evento.erro.mensagem,
  ].filter((parte): parte is string => parte !== undefined && parte.length > 0);
  return partes.join(': ');
}

function instanteIso(timestamp: string | undefined, agora: Date): string {
  if (timestamp !== undefined && /^\d+$/.test(timestamp)) {
    const milis = Number(timestamp) * 1000;
    if (Number.isFinite(milis)) return new Date(milis).toISOString();
  }
  return agora.toISOString();
}

async function aplicarRegrasDoErro(
  deps: DependenciasWebhook,
  codigo: number,
  envio: EnvioDoWebhook,
  avisoPausa: string,
): Promise<void> {
  if (codigo === 131050) {
    await deps.adicionarNaoAceitou(
      envio.contaId,
      envio.telefoneE164,
      'Erro 131050: a pessoa parou de receber marketing desta empresa.',
    );
  } else if (codigo === 131026) {
    await deps.removerNumeroDasListas(envio.contaId, envio.telefoneE164);
  } else if (codigo === 131048 || codigo === 131049) {
    await deps.pausarCampanha(envio.contaId, envio.campanhaId, codigo, avisoPausa);
  }
}

function resumoBase(): ResumoEventoWebhook {
  return {
    duplicado: false,
    ignorado: false,
    statusAtualizado: null,
    codigoErroAplicado: null,
    respostaSalva: false,
    entrouNaoAceitou: false,
    numeroSaiuDaLista: false,
    campanhaPausada: false,
  };
}

async function resolverEnvio(
  deps: DependenciasWebhook,
  idMensagem: string,
  telefoneBruto: string | undefined,
): Promise<EnvioDoWebhook | null> {
  const porMensagem = await deps.buscarEnvioPorMensagem(idMensagem);
  if (porMensagem) return porMensagem;
  const telefone = telefoneE164De(telefoneBruto);
  if (telefone === null) return null;
  return deps.buscarEnvioPorTelefone(telefone);
}

/** Processa um evento já convertido e com a assinatura verificada. */
export async function processarEventoWebhook(
  evento: EventoWebhook,
  deps: DependenciasWebhook,
  agora: Date = new Date(),
): Promise<ResumoEventoWebhook> {
  const resumo = resumoBase();
  const chave = chaveDoEvento(evento);
  if (chave === null || evento.tipo === 'desconhecido') {
    resumo.ignorado = true;
    return resumo;
  }

  if (await deps.eventoConcluido(chave)) {
    resumo.duplicado = true;
    return resumo;
  }
  if (evento.tipo === 'mensagemRecebida') {
    return processarMensagemRecebida(evento, chave, deps, agora, resumo);
  }
  return processarStatusOuErro(evento, chave, deps, agora, resumo);
}

async function processarStatusOuErro(
  evento: Extract<EventoWebhook, { tipo: 'statusMensagem' | 'erroMensagem' }>,
  chave: string,
  deps: DependenciasWebhook,
  agora: Date,
  resumo: ResumoEventoWebhook,
): Promise<ResumoEventoWebhook> {
  const destino = evento.destino;
  const envio = await resolverEnvio(deps, evento.idMensagem, destino);
  const erro = evento.tipo === 'erroMensagem' ? evento.erro : evento.erro;
  const codigo = erro?.codigo ?? null;
  const statusNovo: StatusEnvioBanco =
    evento.tipo === 'erroMensagem' ? 'falhou' : statusBancoDe(evento.status);

  const concluir = () =>
    deps.registrarEvento({
      chaveEvento: chave,
      contaId: envio?.contaId ?? null,
      nomeEvento: evento.nomeEvento,
      tipo: evento.tipo,
      idMensagem: evento.idMensagem,
      statusNovo,
      codigoErro: codigo,
      detalhe: erro !== undefined ? textoDoErro({ erro }) : '',
    });
  if (!envio) {
    await concluir();
    resumo.ignorado = true;
    return resumo;
  }

  const detalheErro = erro !== undefined ? textoDoErro({ erro }) : null;
  if (podeMoverStatus(envio.status, statusNovo)) {
    await deps.atualizarStatusEnvio(
      envio,
      statusNovo,
      statusNovo === 'falhou' ? detalheErro : null,
      enviadoEmAoMover(envio, statusNovo, agora),
      idExternoAGravar(envio, evento.idMensagem),
    );
    resumo.statusAtualizado = statusNovo;
  }

  if (codigo !== null) {
    const aviso =
      erro?.infoMapeada?.significado ??
      `A campanha pausou sozinha: erro ${codigo} ao enviar uma mensagem.`;
    await aplicarRegrasDoErro(deps, codigo, envio, aviso);
    resumo.codigoErroAplicado = codigo;
    resumo.entrouNaoAceitou = codigo === 131050;
    resumo.numeroSaiuDaLista = codigo === 131026;
    resumo.campanhaPausada = codigo === 131048 || codigo === 131049;
  }
  await concluir();
  return resumo;
}

async function processarMensagemRecebida(
  evento: Extract<EventoWebhook, { tipo: 'mensagemRecebida' }>,
  chave: string,
  deps: DependenciasWebhook,
  agora: Date,
  resumo: ResumoEventoWebhook,
): Promise<ResumoEventoWebhook> {
  const telefone = telefoneE164De(evento.de);
  const envio = telefone !== null ? await deps.buscarEnvioPorTelefone(telefone) : null;
  const contaId = envio?.contaId ?? (await deps.contaUnica());
  const texto = evento.texto ?? '';
  const concluir = () =>
    deps.registrarEvento({
      chaveEvento: chave,
      contaId,
      nomeEvento: evento.nomeEvento,
      tipo: evento.tipo,
      idMensagem: evento.idMensagem,
      statusNovo: 'respondida',
      codigoErro: null,
      detalhe: texto.slice(0, 200),
    });
  if (!contaId) {
    await concluir();
    resumo.ignorado = true;
    return resumo;
  }

  // A classificação nunca derruba o webhook: sem chave, sem rede ou
  // custo acima do teto, a Resposta fica sem rótulo para revisão.
  let classificacao: RotuloResposta | null;
  let custoIaUsd: number | null;
  if (texto.trim().length > 0) {
    try {
      const resultado = await deps.classificar(texto);
      classificacao = resultado.rotulo;
      custoIaUsd = resultado.custoUsd;
    } catch {
      classificacao = null;
      custoIaUsd = null;
    }
  } else {
    classificacao = 'outro';
    custoIaUsd = null;
  }

  const resposta: RespostaDoWebhook = {
    contaId,
    envioId: envio?.id ?? null,
    campanhaId: envio?.campanhaId ?? null,
    empresaId: envio?.empresaId ?? null,
    telefoneE164: telefone ?? '',
    razaoSocial: envio?.razaoSocial ?? '',
    texto,
    tipoMensagem: evento.tipoMensagem ?? '',
    idMensagemExterno: evento.idMensagem,
    classificacao,
    custoIaUsd,
    recebidaEm: instanteIso(evento.timestamp, agora),
  };
  await deps.salvarResposta(resposta);
  resumo.respostaSalva = true;

  if (envio && podeMoverStatus(envio.status, 'respondida')) {
    await deps.atualizarStatusEnvio(
      envio,
      'respondida',
      null,
      enviadoEmAoMover(envio, 'respondida', agora),
      null,
    );
    resumo.statusAtualizado = 'respondida';
  }

  if (classificacao !== null && ehRotuloOptOut(classificacao) && telefone !== null) {
    const normalizado = normalizarTelefoneBrasil(telefone);
    if (normalizado?.ehCelular) {
      await deps.adicionarNaoAceitou(
        contaId,
        normalizado.e164,
        `Resposta "${rotuloOptOut(classificacao)}": a pessoa pediu para parar de receber mensagens.`,
      );
      resumo.entrouNaoAceitou = true;
    }
  }
  await concluir();
  return resumo;
}

function rotuloOptOut(rotulo: RotuloResposta): string {
  switch (rotulo) {
    case 'sair':
      return 'sair';
    case 'parar':
      return 'parar';
    case 'nao_tenho_interesse':
      return 'não tenho interesse';
    case 'outro':
      return 'outro';
  }
}

/** Processa um lote de eventos na ordem em que chegaram. */
export async function processarEventosWebhook(
  eventos: readonly EventoWebhook[],
  deps: DependenciasWebhook,
  agora: Date = new Date(),
): Promise<ResumoEventoWebhook[]> {
  const resumos: ResumoEventoWebhook[] = [];
  for (const evento of eventos) {
    resumos.push(await processarEventoWebhook(evento, deps, agora));
  }
  return resumos;
}
