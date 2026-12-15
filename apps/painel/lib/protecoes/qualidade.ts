/**
 * Proteções por Qualidade (AGENTS.md, regras invioláveis): amarela pausa a
 * Campanha sozinha; vermelha para a Campanha (status `parada`) e avisa.
 * Vale a pior entre a Qualidade do Número e a do Modelo da Campanha.
 * `desconhecida` é ausência de sinal da Meta (Modelo novo, sandbox) e não
 * bloqueia. Em produção, sem conseguir ler a Qualidade do Número ou a do Modelo, nada sai.
 */

import type { Qualidade } from '@4zap/whatsapp';

export type AcaoQualidade = 'nada' | 'pausar' | 'parar';

const ORDEM: Readonly<Record<Qualidade, number>> = {
  desconhecida: 0,
  verde: 1,
  amarela: 2,
  vermelha: 3,
};

export const ROTULOS_QUALIDADE: Readonly<Record<Qualidade, string>> = {
  verde: 'Verde',
  amarela: 'Amarela',
  vermelha: 'Vermelha',
  desconhecida: 'Desconhecida',
};

export class ErroQualidadeIndisponivel extends Error {
  override name = 'ErroQualidadeIndisponivel';
}

export function piorQualidade(...qualidades: readonly Qualidade[]): Qualidade {
  let pior: Qualidade = 'desconhecida';
  for (const qualidade of qualidades) {
    if (ORDEM[qualidade] > ORDEM[pior]) pior = qualidade;
  }
  return pior;
}

export function acaoParaQualidade(qualidade: Qualidade): AcaoQualidade {
  if (qualidade === 'vermelha') return 'parar';
  if (qualidade === 'amarela') return 'pausar';
  return 'nada';
}

export function avisoParaAcao(
  acao: AcaoQualidade,
  origem: 'numero' | 'modelo',
  nomeModelo: string,
): string {
  const fonte =
    origem === 'numero' ? 'a qualidade do Número' : `a qualidade do modelo ${nomeModelo}`;
  if (acao === 'parar') {
    return `Campanha parada: ${fonte} está vermelha. Nenhuma mensagem sai até você conferir a aba Número e retomar ou cancelar a campanha.`;
  }
  if (acao === 'pausar') {
    return `Campanha pausada sozinha: ${fonte} está amarela. Confira a aba Número antes de retomar.`;
  }
  return '';
}

export interface CampanhaParaProtecao {
  campanhaId: string;
  contaId: string;
  nomeModelo: string;
}

export interface AcaoAplicadaQualidade {
  campanhaId: string;
  contaId: string;
  nomeModelo: string;
  qualidadeModelo: Qualidade;
  acao: AcaoQualidade;
  aviso: string;
}

export interface DependenciasProtecaoQualidade {
  lerQualidadeNumero(): Promise<Qualidade>;
  lerQualidadeModelo(nomeModelo: string): Promise<Qualidade>;
  /** Campanhas ativas ou pausadas: vermelha também para uma pausada. */
  listarCampanhas(): Promise<readonly CampanhaParaProtecao[]>;
  aoPausar(campanha: CampanhaParaProtecao, aviso: string): Promise<void>;
  aoParar(campanha: CampanhaParaProtecao, aviso: string): Promise<void>;
}

async function lerOuDesconhecida(
  ler: () => Promise<Qualidade>,
  exigir: boolean,
  nomeModelo: string,
): Promise<Qualidade> {
  try {
    return await ler();
  } catch (causa) {
    if (exigir) {
      const motivo = causa instanceof Error ? causa.message : 'erro desconhecido';
      throw new ErroQualidadeIndisponivel(
        `Não foi possível ler a qualidade do modelo ${nomeModelo}; nada sai nesta rodada: ${motivo}`,
        { cause: causa },
      );
    }
    return 'desconhecida';
  }
}

export async function aplicarProtecoesDeQualidade(
  deps: DependenciasProtecaoQualidade,
  opcoes: { exigirQualidadeNumero: boolean },
): Promise<{ qualidadeNumero: Qualidade; acoes: AcaoAplicadaQualidade[] }> {
  let qualidadeNumero: Qualidade;
  try {
    qualidadeNumero = await deps.lerQualidadeNumero();
  } catch (causa) {
    if (opcoes.exigirQualidadeNumero) {
      const motivo = causa instanceof Error ? causa.message : 'erro desconhecido';
      throw new ErroQualidadeIndisponivel(
        `Não foi possível ler a qualidade do Número; nada sai nesta rodada: ${motivo}`,
        { cause: causa },
      );
    }
    qualidadeNumero = 'desconhecida';
  }

  const campanhas = await deps.listarCampanhas();
  const qualidadePorModelo = new Map<string, Qualidade>();
  const acoes: AcaoAplicadaQualidade[] = [];

  for (const campanha of campanhas) {
    let qualidadeModelo = qualidadePorModelo.get(campanha.nomeModelo);
    if (qualidadeModelo === undefined) {
      qualidadeModelo = await lerOuDesconhecida(
        () => deps.lerQualidadeModelo(campanha.nomeModelo),
        opcoes.exigirQualidadeNumero,
        campanha.nomeModelo,
      );
      qualidadePorModelo.set(campanha.nomeModelo, qualidadeModelo);
    }
    const acao = acaoParaQualidade(piorQualidade(qualidadeNumero, qualidadeModelo));
    const origem = ORDEM[qualidadeNumero] >= ORDEM[qualidadeModelo] ? 'numero' : 'modelo';
    const aviso = avisoParaAcao(acao, origem, campanha.nomeModelo);
    acoes.push({ ...campanha, qualidadeModelo, acao, aviso });

    if (acao === 'parar') await deps.aoParar(campanha, aviso);
    else if (acao === 'pausar') await deps.aoPausar(campanha, aviso);
  }

  return { qualidadeNumero, acoes };
}
