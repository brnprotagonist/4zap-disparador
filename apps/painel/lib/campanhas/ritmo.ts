/**
 * Ritmo da Campanha (CONTEXT.md): a Rodada se divide em dias, com um
 * teto de empresas por dia, e o envio sai só de segunda a sexta, exceto
 * feriados nacionais, das 9h às 17h (horário de Brasília), espalhado ao
 * longo do dia.
 *
 * Função pura: dado o instante inicial, devolve um `agendado_para` por
 * mensagem, em ordem. O fuso é resolvido pelo Intl (America/Sao_Paulo);
 * o horário de verão não existe mais no Brasil, então as contas em UTC
 * abaixo são estáveis, mas dia da semana e dia do mês vêm sempre do
 * horário de Brasília.
 */

import { ehFeriadoNacional } from './feriados';

export const FUSO_BRASILIA = 'America/Sao_Paulo';

/** Início e fim da janela diária de envio, em minutos desde 9h (480 min = 8h). */
export const JANELA_MINUTOS = 8 * 60;

export interface EntradaRitmo {
  quantidade: number;
  /** Teto de empresas por dia útil. */
  empresasPorDia: number;
  /** Instante a partir do qual se agenda (normalmente, a criação da campanha). */
  inicio: Date;
}

interface DiaBrasilia {
  ano: number;
  mes: number;
  dia: number;
  /** 0 = domingo … 6 = sábado, em Brasília. */
  diaDaSemana: number;
}

const formato = new Intl.DateTimeFormat('en-US', {
  timeZone: FUSO_BRASILIA,
  weekday: 'short',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const DIA_POR_SIGLA: Readonly<Record<string, number>> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function diaEmBrasilia(instante: Date): DiaBrasilia {
  const partes = formato.formatToParts(instante);
  let diaDaSemana = -1;
  let ano = 0;
  let mes = 0;
  let dia = 0;
  for (const parte of partes) {
    if (parte.type === 'weekday') diaDaSemana = DIA_POR_SIGLA[parte.value] ?? -1;
    else if (parte.type === 'year') ano = Number(parte.value);
    else if (parte.type === 'month') mes = Number(parte.value);
    else if (parte.type === 'day') dia = Number(parte.value);
  }
  return { ano, mes, dia, diaDaSemana };
}

/** Dia `AAAA-MM-DD` em Brasília. */
export function diaIsoEmBrasilia(instante: Date): string {
  const { ano, mes, dia } = diaEmBrasilia(instante);
  return `${String(ano).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Verdadeiro para uma data de calendário real no formato `AAAA-MM-DD`. */
export function diaIsoValido(dia: string): boolean {
  const casamento = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia);
  if (!casamento) return false;
  const ano = Number(casamento[1]);
  const mes = Number(casamento[2]);
  const diaDoMes = Number(casamento[3]);
  if (mes < 1 || mes > 12 || diaDoMes < 1 || diaDoMes > 31) return false;
  const data = new Date(Date.UTC(ano, mes - 1, diaDoMes));
  return (
    data.getUTCFullYear() === ano &&
    data.getUTCMonth() === mes - 1 &&
    data.getUTCDate() === diaDoMes
  );
}

/** Instante UTC de `minutos` depois das 9h de Brasília do dia dado. */
function instanteDoDia(
  dia: Pick<DiaBrasilia, 'ano' | 'mes' | 'dia'>,
  minutosDesdeAs9: number,
): Date {
  // Brasília é UTC-3 sem horário de verão: 9h em Brasília = 12h UTC.
  return new Date(Date.UTC(dia.ano, dia.mes - 1, dia.dia, 12, 0, 0) + minutosDesdeAs9 * 60_000);
}

/**
 * Instante de início do Ritmo: 9h de Brasília do dia `inicioEm` quando
 * ele está no futuro; `agora` quando o campo está ausente, o dia é hoje
 * ou a data não é válida (a validação recusa datas passadas e malformadas).
 */
export function inicioDaCampanha(inicioEm: string | undefined, agora: Date): Date {
  if (inicioEm === undefined || !diaIsoValido(inicioEm)) return agora;
  if (inicioEm <= diaIsoEmBrasilia(agora)) return agora;
  const [ano, mes, dia] = inicioEm.split('-').map(Number) as [number, number, number];
  return instanteDoDia({ ano, mes, dia }, 0);
}

/** Próximo dia de calendário (em Brasília) depois do dia dado. */
function diaSeguinte(dia: DiaBrasilia): DiaBrasilia {
  const meioDia = instanteDoDia(dia, 3 * 60); // meio-dia de Brasília do mesmo dia
  meioDia.setUTCDate(meioDia.getUTCDate() + 1);
  return diaEmBrasilia(meioDia);
}

function ehDiaUtil(dia: DiaBrasilia): boolean {
  return (
    dia.diaDaSemana >= 1 && dia.diaDaSemana <= 5 && !ehFeriadoNacional(dia.ano, dia.mes, dia.dia)
  );
}

/**
 * Agenda `quantidade` envios: no máximo `empresasPorDia` por dia útil,
 * espalhados entre 9h e 17h. Se `inicio` cai dentro da janela de um dia
 * útil, o primeiro dia recebe no máximo a fração do teto que cabe nos
 * minutos restantes, espalhada de `inicio` até 17h; horários anteriores
 * a `inicio` fora dessa faixa são pulados e compensados nos dias seguintes.
 */
export function agendarEnvios(entrada: EntradaRitmo): Date[] {
  const { quantidade, empresasPorDia, inicio } = entrada;
  if (!Number.isInteger(quantidade) || quantidade < 1) return [];
  if (!Number.isInteger(empresasPorDia) || empresasPorDia < 1) {
    throw new Error('O ritmo precisa de ao menos 1 empresa por dia.');
  }

  const agendados: Date[] = [];
  let dia = diaEmBrasilia(inicio);
  const inicioMs = inicio.getTime();
  // Proteção contra laço infinito: 366 dias de calendário bastam para
  // qualquer rodada (máx. 250 empresas, ≥1/dia útil).
  for (let protecao = 0; agendados.length < quantidade && protecao < 366; protecao += 1) {
    if (ehDiaUtil(dia)) {
      const restantes = quantidade - agendados.length;
      const aberturaMs = instanteDoDia(dia, 0).getTime();
      const fechamentoMs = instanteDoDia(dia, JANELA_MINUTOS).getTime();
      if (inicioMs > aberturaMs && inicioMs < fechamentoMs) {
        const janelaRestanteMs = fechamentoMs - inicioMs;
        const tetoParcial = Math.ceil(
          (empresasPorDia * janelaRestanteMs) / (JANELA_MINUTOS * 60_000),
        );
        const desteDia = Math.min(empresasPorDia, restantes, tetoParcial);
        for (let i = 0; i < desteDia; i += 1) {
          agendados.push(new Date(inicioMs + Math.floor((i * janelaRestanteMs) / desteDia)));
        }
      } else {
        const desteDia = Math.min(empresasPorDia, restantes);
        for (let i = 0; i < desteDia; i += 1) {
          // Espalha as mensagens do dia entre 9h e 17h (nunca às 17h em ponto).
          const minutos = Math.floor((i * JANELA_MINUTOS) / desteDia);
          const instante = instanteDoDia(dia, minutos);
          // No primeiro dia, horários já passados são pulados.
          if (instante.getTime() >= inicioMs) {
            agendados.push(instante);
          }
        }
      }
    }
    dia = diaSeguinte(dia);
  }
  if (agendados.length < quantidade) {
    throw new Error('Não foi possível montar o ritmo da campanha dentro de um ano.');
  }
  return agendados;
}

export interface ResumoDoRitmo {
  primeiroDia: string;
  ultimoDia: string;
  dias: number;
}

/**
 * Primeiro e último dia (ISO de Brasília) e quantos dias distintos têm
 * envio no Ritmo. Sem envios (quantidade menor que 1), `dias` é 0 e as
 * datas ficam vazias.
 */
export function resumoDoRitmo(entrada: EntradaRitmo): ResumoDoRitmo {
  const agendados = agendarEnvios(entrada);
  if (agendados.length === 0) return { primeiroDia: '', ultimoDia: '', dias: 0 };
  const dias = new Set<string>();
  for (const instante of agendados) dias.add(diaIsoEmBrasilia(instante));
  const ordenados = [...dias].sort();
  return {
    primeiroDia: ordenados[0] as string,
    ultimoDia: ordenados[ordenados.length - 1] as string,
    dias: ordenados.length,
  };
}

/**
 * O próprio instante, se ele cai de segunda a sexta (sem feriado
 * nacional) entre 9h e 17h de Brasília; senão, as 9h do próximo dia útil.
 */
export function proximoInstanteNaJanela(instante: Date): Date {
  const dia = diaEmBrasilia(instante);
  if (ehDiaUtil(dia)) {
    const abertura = instanteDoDia(dia, 0);
    if (instante.getTime() < abertura.getTime()) return abertura;
    if (instante.getTime() < instanteDoDia(dia, JANELA_MINUTOS).getTime()) return instante;
  }
  let proximo = diaSeguinte(dia);
  while (!ehDiaUtil(proximo)) proximo = diaSeguinte(proximo);
  return instanteDoDia(proximo, 0);
}

/**
 * Novo horário para cada envio pendente de uma campanha retomada, na
 * ordem dada, pelo mesmo Ritmo da criação e a partir de `agora`.
 */
export function planoDeRetomada(
  envioIds: readonly string[],
  empresasPorDia: number,
  agora: Date,
): Array<{ id: string; agendadoPara: Date }> {
  const horarios = agendarEnvios({
    quantidade: envioIds.length,
    empresasPorDia,
    inicio: agora,
  });
  return envioIds.map((id, indice) => ({ id, agendadoPara: horarios[indice] as Date }));
}
