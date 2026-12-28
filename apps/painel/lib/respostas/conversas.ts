import { mascararTelefone } from '../telefone';
import { dataHoraEmBrasilia, horaEmBrasilia, rotuloDoDiaEmBrasilia } from '../painel/apresentacao';
import { ehRotuloOptOut, ROTULOS_RESPOSTA, type RotuloResposta } from './classificador';
import type { AvisoPausaCampanha, RespostaGuardada } from './tipos';

export type FiltroConversas = 'todas' | 'novas' | 'sairam';

export interface ConversaResposta {
  telefoneE164: string;
  telefoneMascarado: string;
  empresa: string;
  respostas: RespostaGuardada[];
  ultima: RespostaGuardada;
  nova: boolean;
  naoLidas: number;
  bloqueada: boolean;
  saiu: boolean;
  classificacao: RotuloResposta | null;
  campanha: string | null;
  mensagem: string | null;
}

export interface ContagemConversas {
  todas: number;
  novas: number;
  sairam: number;
}

function instante(iso: string): number {
  const valor = Date.parse(iso);
  return Number.isNaN(valor) ? 0 : valor;
}

/** Texto em minúsculas e sem acentos, para busca e comparação. */
export function normalizarParaBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Agrupa as respostas por telefone: cada telefone vira uma conversa, com as
 * respostas em ordem cronológica. Conversas mais recentes vêm primeiro.
 * `lidasLocais` permite refletir na hora uma leitura ainda em trânsito.
 */
export function montarConversas(
  respostas: readonly RespostaGuardada[],
  lidasLocais: ReadonlySet<string> = new Set<string>(),
): ConversaResposta[] {
  const porTelefone = new Map<string, RespostaGuardada[]>();
  for (const resposta of respostas) {
    const lista = porTelefone.get(resposta.telefoneE164);
    if (lista) lista.push(resposta);
    else porTelefone.set(resposta.telefoneE164, [resposta]);
  }

  const conversas: ConversaResposta[] = [];
  for (const [telefoneE164, lista] of porTelefone) {
    const ordenadas = [...lista].sort((a, b) => {
      const diferenca = instante(a.recebidaEm) - instante(b.recebidaEm);
      return diferenca !== 0 ? diferenca : a.id.localeCompare(b.id);
    });
    const ultima = ordenadas[ordenadas.length - 1];
    if (!ultima) continue;
    const estaLida = (resposta: RespostaGuardada) =>
      resposta.lidaEm !== null || lidasLocais.has(resposta.id);
    const empresa =
      [...ordenadas]
        .reverse()
        .find((resposta) => resposta.razaoSocial.trim().length > 0)
        ?.razaoSocial.trim() ?? '';
    const bloqueada = ordenadas.some((resposta) => resposta.bloqueada);
    const saiu =
      bloqueada ||
      ordenadas.some(
        (resposta) => resposta.classificacao !== null && ehRotuloOptOut(resposta.classificacao),
      );
    const campanha =
      [...ordenadas].reverse().find((resposta) => resposta.campanha !== null)?.campanha ?? null;
    const mensagem =
      [...ordenadas].reverse().find((resposta) => resposta.mensagem !== null)?.mensagem ?? null;
    const classificacao =
      [...ordenadas].reverse().find((resposta) => resposta.classificacao !== null)?.classificacao ??
      null;
    const naoLidas = ordenadas.filter((resposta) => !estaLida(resposta)).length;

    conversas.push({
      telefoneE164,
      telefoneMascarado: mascararTelefone(telefoneE164),
      empresa,
      respostas: ordenadas,
      ultima,
      nova: naoLidas > 0,
      naoLidas,
      bloqueada,
      saiu,
      classificacao,
      campanha,
      mensagem,
    });
  }

  return conversas.sort((a, b) => {
    const diferenca = instante(b.ultima.recebidaEm) - instante(a.ultima.recebidaEm);
    return diferenca !== 0 ? diferenca : a.telefoneE164.localeCompare(b.telefoneE164);
  });
}

export function contarConversas(conversas: readonly ConversaResposta[]): ContagemConversas {
  return {
    todas: conversas.length,
    novas: conversas.filter((conversa) => conversa.nova).length,
    sairam: conversas.filter((conversa) => conversa.saiu).length,
  };
}

/** Filtra por chip (Todas, Novas, Saíram) e busca sem acentos em empresa ou texto. */
export function filtrarConversas(
  conversas: readonly ConversaResposta[],
  busca: string,
  filtro: FiltroConversas,
): ConversaResposta[] {
  const termo = normalizarParaBusca(busca.trim());
  return conversas.filter((conversa) => {
    if (filtro === 'novas' && !conversa.nova) return false;
    if (filtro === 'sairam' && !conversa.saiu) return false;
    if (!termo) return true;
    const alvo = normalizarParaBusca(
      [conversa.empresa, ...conversa.respostas.map((resposta) => resposta.texto)].join(' '),
    );
    return alvo.includes(termo);
  });
}

export function rotuloClassificacao(classificacao: RotuloResposta | null): string {
  return classificacao === null ? 'Aguardando classificação' : ROTULOS_RESPOSTA[classificacao];
}

const FORMATO_DIA_BRASILIA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function diaEmBrasilia(instante: string): string | null {
  const data = new Date(instante);
  if (Number.isNaN(data.getTime())) return null;
  return FORMATO_DIA_BRASILIA.format(data);
}

function diaAnterior(hoje: string): string {
  const referencia = new Date(`${hoje}T12:00:00Z`);
  referencia.setUTCDate(referencia.getUTCDate() - 1);
  return referencia.toISOString().slice(0, 10);
}

/**
 * Data curta da lista de Respostas, sempre em America/Sao_Paulo:
 * hoje mostra a hora (`15h54`), ontem `ontem`, no mesmo ano `18/12` e de
 * outro ano `18/12/25`.
 */
export function rotuloDataListaRespostas(instante: string, hoje: string): string {
  const dia = diaEmBrasilia(instante);
  if (!dia) return '—';
  if (dia === hoje) return horaEmBrasilia(instante);
  if (dia === diaAnterior(hoje)) return 'ontem';
  const [ano = '', mes = '', diaDoMes = ''] = dia.split('-');
  if (ano === hoje.slice(0, 4)) return `${diaDoMes}/${mes}`;
  return `${diaDoMes}/${mes}/${ano.slice(2)}`;
}

/**
 * Data e hora curtas do painel lateral, em America/Sao_Paulo, sem segundos:
 * `18/12/2026, 15h54`.
 */
export function dataHoraCurtaEmBrasilia(instante: string | null | undefined): string {
  if (!instante) return '—';
  const dia = diaEmBrasilia(instante);
  if (!dia) return '—';
  const [ano = '', mes = '', diaDoMes = ''] = dia.split('-');
  return `${diaDoMes}/${mes}/${ano}, ${horaEmBrasilia(instante)}`;
}

/**
 * Só marca como lida a conversa que a pessoa abriu no painel de conversa.
 * No celular, ver a lista não abre nem marca nenhuma conversa.
 */
export function podeMarcarComoLida(aberta: boolean, painel: 'list' | 'chat' | 'details'): boolean {
  return aberta && painel === 'chat';
}

const FUSO_BRASILIA = { timeZone: 'America/Sao_Paulo' } as const;

/** Uma linha compacta por Campanha para o aviso de pausa da aba Respostas. */
export function linhaDeAvisoPausa(aviso: AvisoPausaCampanha): string {
  const codigo = aviso.codigoErro !== null ? ` (erro ${aviso.codigoErro})` : '';
  const quando = aviso.pausaEm
    ? ` — pausou em ${new Date(aviso.pausaEm).toLocaleString('pt-BR', FUSO_BRASILIA)}`
    : '';
  return `${aviso.nomeCampanha}${codigo}: ${aviso.aviso}${quando}`;
}

export type ItemConversa =
  | { tipo: 'dia'; chave: string; rotulo: string }
  | { tipo: 'enviada'; chave: string; texto: string; horario: string; dataHora: string }
  | { tipo: 'recebida'; chave: string; texto: string; horario: string; dataHora: string };

/** Sequência de dia, nossa mensagem e resposta, em ordem cronológica. */
export function montarItensDaConversa(
  respostas: readonly RespostaGuardada[],
  hoje: string,
): ItemConversa[] {
  const ordenadas = [...respostas].sort((a, b) => {
    const diferenca = instante(a.recebidaEm) - instante(b.recebidaEm);
    return diferenca !== 0 ? diferenca : a.id.localeCompare(b.id);
  });
  const itens: ItemConversa[] = [];
  let diaAtual: string | null = null;
  let sequencia = 0;
  const adicionarDia = (rotulo: string) => {
    if (rotulo === diaAtual) return;
    diaAtual = rotulo;
    itens.push({ tipo: 'dia', chave: `dia-${sequencia++}`, rotulo });
  };

  for (const resposta of ordenadas) {
    if (resposta.mensagemEnviada !== null || resposta.enviadaEm !== null) {
      const diaEnvio = resposta.enviadaEm ?? resposta.recebidaEm;
      adicionarDia(rotuloDoDiaEmBrasilia(diaEnvio, hoje));
      itens.push({
        tipo: 'enviada',
        chave: `${resposta.id}-enviada`,
        texto: resposta.mensagemEnviada ?? '—',
        horario: horaEmBrasilia(resposta.enviadaEm),
        dataHora: dataHoraEmBrasilia(resposta.enviadaEm),
      });
    }
    adicionarDia(rotuloDoDiaEmBrasilia(resposta.recebidaEm, hoje));
    itens.push({
      tipo: 'recebida',
      chave: `${resposta.id}-recebida`,
      texto: resposta.texto || '(sem texto)',
      horario: horaEmBrasilia(resposta.recebidaEm),
      dataHora: dataHoraEmBrasilia(resposta.recebidaEm),
    });
  }
  return itens;
}
