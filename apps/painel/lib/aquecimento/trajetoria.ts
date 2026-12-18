/**
 * Trajetória de aquecimento do Número (spec da primeira versão, tabela dos
 * 14 dias; CONTEXT.md: Número novo, Trajetória de aquecimento, Degrau).
 * Sem "maturadores": o uso dos dias 1 a 7 é humano, no app.
 */

import type { Qualidade } from '@4zap/whatsapp';

export const DEGRAUS = [30, 60, 120, 250] as const;
export type Degrau = (typeof DEGRAUS)[number];

export const TAXA_MINIMA_RESPOSTAS = 0.1;
export const PRIMEIRO_DISPARO_NOVO = 50;
export const LOTE_TESTE_USADO = 30;
export const DIA_PRIMEIRO_DISPARO = 8;
export const DIA_DEGRAUS = 10;

export type OrigemNumero = 'novo' | 'usado';

export type IdEtapa = 'preparacao' | 'uso_humano' | 'conexao' | 'primeiro_disparo' | 'degraus';

export interface Etapa {
  id: IdEtapa;
  dias: string;
  titulo: string;
  oQueFazer: string;
}

export const ETAPAS: readonly Etapa[] = [
  {
    id: 'preparacao',
    dias: '0',
    titulo: 'Preparação',
    oQueFazer:
      'Chip físico ou eSIM no nome da empresa, WhatsApp Business atualizado, perfil completo, 20 a 50 contatos reais salvos.',
  },
  {
    id: 'uso_humano',
    dias: '1–7',
    titulo: 'Uso humano',
    oQueFazer:
      'Uso humano por 10 a 20 minutos por dia. Os outros puxam conversa. Áudio, foto, ligação e status. Sem links e sem envio em massa. No máximo 10 contatos novos por dia.',
  },
  {
    id: 'conexao',
    dias: '7–8',
    titulo: 'Conexão',
    oQueFazer:
      'Conexão por coexistência. O painel lê o histórico, a qualidade, o limite e o status.',
  },
  {
    id: 'primeiro_disparo',
    dias: '8–10',
    titulo: 'Primeiro disparo',
    oQueFazer: 'Primeiro disparo para 30 a 50 clientes atuais. Meta: mais de 10% de respostas.',
  },
  {
    id: 'degraus',
    dias: '10–14+',
    titulo: 'Degraus',
    oQueFazer:
      'Empresas novas em degraus de 30 → 60 → 120 → 250. Sobe com qualidade verde e mais de 10% de respostas. Volta um degrau com qualidade amarela. Para tudo com vermelha.',
  },
];

// ---------- Detecção de Número novo ----------

export interface SinaisNumero {
  /** Pergunta na conexão: a pessoa diz se o Número é novo ou já usado. */
  respostaConexao: OrigemNumero;
  /** Dados da Meta lidos pela Kapso; `null` quando não foi possível ler. */
  meta: { qualidade: Qualidade; limiteEmpresas24h: number | null } | null;
  /** Envios que já saíram por este Número; `null` quando não foi possível ler. */
  historicoEnvios: number | null;
}

export interface DeteccaoNumero {
  origem: OrigemNumero;
  motivos: string[];
}

/**
 * Número usado só quando a pessoa diz que é usado e a Meta ou o histórico
 * confirmam o uso. Na dúvida, o Número é tratado como novo.
 */
export function detectarNumeroNovo(sinais: SinaisNumero): DeteccaoNumero {
  const motivos: string[] = [];
  let usoConfirmado = false;

  if (sinais.meta === null) {
    motivos.push('Dados da Meta não lidos.');
  } else {
    const qualidadeMedida = sinais.meta.qualidade !== 'desconhecida';
    const limiteAcimaDoInicial = (sinais.meta.limiteEmpresas24h ?? 0) > 250;
    if (qualidadeMedida || limiteAcimaDoInicial) {
      usoConfirmado = true;
      motivos.push(
        limiteAcimaDoInicial
          ? 'A Meta já liberou mais de 250 empresas por dia para este Número.'
          : 'A Meta já mediu a qualidade deste Número.',
      );
    } else {
      motivos.push('A Meta ainda não mediu a qualidade deste Número.');
    }
  }

  if (sinais.historicoEnvios === null) {
    motivos.push('Histórico de envios não lido.');
  } else if (sinais.historicoEnvios > 0) {
    usoConfirmado = true;
    motivos.push(`O Número já enviou ${sinais.historicoEnvios} mensagens pela API.`);
  } else {
    motivos.push('O Número ainda não enviou mensagens pela API.');
  }

  if (sinais.respostaConexao === 'novo') {
    motivos.unshift('Na conexão, você disse que o Número é novo.');
    return { origem: 'novo', motivos };
  }
  motivos.unshift('Na conexão, você disse que o Número já é usado.');
  if (!usoConfirmado) {
    motivos.push('Sem confirmação de uso pela Meta ou pelo histórico: segue como Número novo.');
    return { origem: 'novo', motivos };
  }
  return { origem: 'usado', motivos };
}

// ---------- Datas (dias `AAAA-MM-DD` de Brasília) ----------

function paraUtc(dia: string): number {
  const [ano, mes, data] = dia.split('-').map(Number);
  return Date.UTC(ano ?? 0, (mes ?? 1) - 1, data ?? 1);
}

export function somarDias(dia: string, dias: number): string {
  return new Date(paraUtc(dia) + dias * 86_400_000).toISOString().slice(0, 10);
}

export function diasEntre(inicio: string, fim: string): number {
  return Math.round((paraUtc(fim) - paraUtc(inicio)) / 86_400_000);
}

function diaUtil(dia: string): boolean {
  const semana = new Date(paraUtc(dia)).getUTCDay();
  return semana !== 0 && semana !== 6;
}

function diaUtilAnterior(dia: string): string {
  let anterior = somarDias(dia, -1);
  while (!diaUtil(anterior)) anterior = somarDias(anterior, -1);
  return anterior;
}

/**
 * Dias úteis seguidos com envio até hoje. O envio só sai de segunda a
 * sexta, então o fim de semana não quebra a sequência. Hoje sem envio
 * ainda não quebra: conta a partir do dia útil anterior.
 */
export function diasSeguidosDeEnvio(diasComEnvio: Iterable<string>, hoje: string): number {
  const dias = new Set(diasComEnvio);
  let dia = diaUtil(hoje) && dias.has(hoje) ? hoje : diaUtilAnterior(hoje);
  let seguidos = 0;
  while (dias.has(dia)) {
    seguidos += 1;
    dia = diaUtilAnterior(dia);
  }
  return seguidos;
}

// ---------- Estado e avaliação diária ----------

export interface EstadoAquecimento {
  respostaConexao: OrigemNumero;
  origem: OrigemNumero;
  /** Dia 0 da trajetória. */
  inicio: string;
  degrau: Degrau;
  degrauDesde: string;
  parado: boolean;
  limiteDiario: number;
  avaliadoEm: string | null;
  desceuEm: string | null;
}

export function iniciarTrajetoria(
  deteccao: DeteccaoNumero,
  respostaConexao: OrigemNumero,
  hoje: string,
): EstadoAquecimento {
  const inicio = deteccao.origem === 'usado' ? somarDias(hoje, -DIA_PRIMEIRO_DISPARO) : hoje;
  const estado: EstadoAquecimento = {
    respostaConexao,
    origem: deteccao.origem,
    inicio,
    degrau: DEGRAUS[0],
    degrauDesde: somarDias(inicio, DIA_DEGRAUS),
    parado: false,
    limiteDiario: 0,
    avaliadoEm: hoje,
    desceuEm: null,
  };
  return { ...estado, limiteDiario: limiteDoDia(estado, hoje) };
}

export function diaDaTrajetoria(estado: Pick<EstadoAquecimento, 'inicio'>, hoje: string): number {
  return Math.max(diasEntre(estado.inicio, hoje), 0);
}

export function etapaDoDia(dia: number): Etapa {
  const id: IdEtapa =
    dia <= 0
      ? 'preparacao'
      : dia < 7
        ? 'uso_humano'
        : dia < DIA_PRIMEIRO_DISPARO
          ? 'conexao'
          : dia < DIA_DEGRAUS
            ? 'primeiro_disparo'
            : 'degraus';
  const etapa = ETAPAS.find((item) => item.id === id);
  if (!etapa) throw new Error(`Etapa ${id} fora da tabela.`);
  return etapa;
}

/** Empresas por dia que a fila pode liberar hoje. */
export function limiteDoDia(estado: EstadoAquecimento, hoje: string): number {
  if (estado.parado) return 0;
  const dia = diaDaTrajetoria(estado, hoje);
  if (dia < DIA_PRIMEIRO_DISPARO) return 0;
  if (dia < DIA_DEGRAUS) {
    return estado.origem === 'usado' ? LOTE_TESTE_USADO : PRIMEIRO_DISPARO_NOVO;
  }
  return estado.degrau;
}

function degrauVizinho(degrau: Degrau, passo: 1 | -1): Degrau {
  const indice = DEGRAUS.indexOf(degrau) + passo;
  return DEGRAUS[Math.min(Math.max(indice, 0), DEGRAUS.length - 1)] ?? degrau;
}

export interface DesempenhoDoDegrau {
  /** Envios que saíram desde `degrauDesde`, até ontem. */
  enviados: number;
  respondidos: number;
}

export interface AvaliacaoAquecimento {
  estado: EstadoAquecimento;
  mudanca: 'nenhuma' | 'subiu' | 'desceu' | 'parou' | 'retomou';
}

/**
 * Avaliação feita antes de cada rodada da fila e ao abrir a aba Número.
 * Vermelha para tudo na hora; só leitura verde tira da parada e volta ao
 * primeiro Degrau. Amarela desce um Degrau no máximo uma vez por dia; subir
 * só na primeira avaliação do dia, olhando os envios do Degrau até ontem.
 */
export function avaliarAquecimento(entrada: {
  estado: EstadoAquecimento;
  hoje: string;
  qualidade: Qualidade;
  desempenho: DesempenhoDoDegrau;
}): AvaliacaoAquecimento {
  const { hoje, qualidade, desempenho } = entrada;
  let estado: EstadoAquecimento = { ...entrada.estado };
  let mudanca: AvaliacaoAquecimento['mudanca'] = 'nenhuma';
  const naFaseDeDegraus = diaDaTrajetoria(estado, hoje) >= DIA_DEGRAUS;

  if (qualidade === 'vermelha') {
    if (!estado.parado) mudanca = 'parou';
    estado = { ...estado, parado: true };
  } else if (estado.parado && qualidade !== 'verde') {
    // Só leitura verde tira da parada; amarela e desconhecida a mantêm (limite 0).
    estado = { ...estado, avaliadoEm: hoje };
  } else if (estado.parado) {
    estado = {
      ...estado,
      parado: false,
      degrau: DEGRAUS[0],
      degrauDesde: naFaseDeDegraus ? hoje : estado.degrauDesde,
      avaliadoEm: hoje,
    };
    mudanca = 'retomou';
  } else if (qualidade === 'amarela') {
    if (naFaseDeDegraus && estado.desceuEm !== hoje) {
      const anterior = degrauVizinho(estado.degrau, -1);
      if (anterior !== estado.degrau) mudanca = 'desceu';
      estado = { ...estado, degrau: anterior, degrauDesde: hoje, desceuEm: hoje };
    }
    estado = { ...estado, avaliadoEm: hoje };
  } else if (estado.avaliadoEm !== hoje) {
    const proximo = degrauVizinho(estado.degrau, 1);
    if (
      qualidade === 'verde' &&
      naFaseDeDegraus &&
      estado.degrauDesde < hoje &&
      proximo !== estado.degrau &&
      desempenho.enviados > 0 &&
      desempenho.respondidos / desempenho.enviados > TAXA_MINIMA_RESPOSTAS
    ) {
      mudanca = 'subiu';
      estado = { ...estado, degrau: proximo, degrauDesde: hoje };
    }
    estado = { ...estado, avaliadoEm: hoje };
  }

  return { estado: { ...estado, limiteDiario: limiteDoDia(estado, hoje) }, mudanca };
}

export interface ResumoAquecimento {
  origem: OrigemNumero;
  dia: number;
  etapa: Etapa;
  oQueFazerHoje: string;
  degrau: Degrau | null;
  parado: boolean;
  limiteDiario: number;
}

export function resumirAquecimento(estado: EstadoAquecimento, hoje: string): ResumoAquecimento {
  const dia = diaDaTrajetoria(estado, hoje);
  const etapa = etapaDoDia(dia);
  const limiteDiario = limiteDoDia(estado, hoje);
  let oQueFazerHoje = etapa.oQueFazer;
  if (estado.parado) {
    oQueFazerHoje =
      'Qualidade vermelha: tudo parado. Confira os bloqueios e as denúncias antes de qualquer envio.';
  } else if (etapa.id === 'primeiro_disparo' && estado.origem === 'usado') {
    oQueFazerHoje = `Número já usado: comece com um lote de teste de ${LOTE_TESTE_USADO} empresas. Meta: mais de 10% de respostas.`;
  } else if (etapa.id === 'degraus') {
    oQueFazerHoje = `Hoje, até ${estado.degrau} empresas novas. ${etapa.oQueFazer}`;
  }
  return {
    origem: estado.origem,
    dia,
    etapa,
    oQueFazerHoje,
    degrau: etapa.id === 'degraus' ? estado.degrau : null,
    parado: estado.parado,
    limiteDiario,
  };
}

export const MENSAGEM_SEM_TRAJETORIA =
  'A trajetória de aquecimento ainda não começou: responda a pergunta da conexão na aba Número. ' +
  'Até lá nenhuma campanha é confirmada, porque o Número pode ser novo.';

/** Sem trajetória o Número pode ser novo: a confirmação da campanha para. */
export function exigirTrajetoria(estado: EstadoAquecimento | null): EstadoAquecimento {
  if (estado === null) throw new Error(MENSAGEM_SEM_TRAJETORIA);
  return estado;
}

/**
 * Aviso da tela de Campanhas: o Ritmo pode pedir mais que o limite de hoje,
 * mas a fila não passa dele; o resto espera os dias seguintes.
 */
export function avisoDoDegrau(
  empresasPorDia: number,
  resumo: Pick<ResumoAquecimento, 'etapa' | 'limiteDiario' | 'parado'> | null,
): string | null {
  if (resumo === null) {
    return MENSAGEM_SEM_TRAJETORIA;
  }
  if (resumo.parado) {
    return 'Qualidade vermelha: a trajetória de aquecimento está parada e nenhuma empresa sai hoje.';
  }
  if (resumo.limiteDiario === 0) {
    return `O Número está na etapa ${resumo.etapa.titulo} da trajetória de aquecimento: nenhuma empresa sai pelo painel hoje.`;
  }
  if (empresasPorDia > resumo.limiteDiario) {
    return `O Número está na etapa ${resumo.etapa.titulo}: a fila envia no máximo ${resumo.limiteDiario} empresas por dia. O que passar disso fica na fila para os dias seguintes.`;
  }
  return null;
}
