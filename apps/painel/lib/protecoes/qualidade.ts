/**
 * Proteções por Qualidade (CONTEXT.md: Qualidade, Número, Modelo).
 *
 * Regra inviolável: qualidade amarela pausa a Campanha sozinha;
 * qualidade vermelha para a Campanha (status `parada`, sem envios até a
 * pessoa agir) com aviso visível. Vale a pior entre a qualidade do
 * Número e a do Modelo da Campanha. `desconhecida` não bloqueia: é a
 * ausência de leitura (sandbox, rede fora), não um sinal da Meta.
 */

import type { Qualidade } from '@4zap/whatsapp';

export type { Qualidade };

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

/** A pior qualidade entre as informadas (vermelha > amarela > verde). */
export function piorQualidade(...qualidades: readonly Qualidade[]): Qualidade {
  let pior: Qualidade = 'desconhecida';
  for (const qualidade of qualidades) {
    if (ORDEM[qualidade] > ORDEM[pior]) pior = qualidade;
  }
  return pior;
}

/** O que fazer com uma Campanha diante de uma Qualidade. */
export function acaoParaQualidade(qualidade: Qualidade): AcaoQualidade {
  if (qualidade === 'vermelha') return 'parar';
  if (qualidade === 'amarela') return 'pausar';
  return 'nada';
}

/** Aviso visível que acompanha a pausa/parada automática. */
export function avisoParaAcao(
  acao: AcaoQualidade,
  origem: 'numero' | 'modelo',
  nomeModelo?: string,
): string {
  const fonte =
    origem === 'numero'
      ? 'a qualidade do Número está'
      : `a qualidade do Modelo${nomeModelo ? ` ${nomeModelo}` : ''} está`;
  if (acao === 'parar') {
    return `Campanha parada: ${fonte} vermelha. Nenhuma mensagem sai até você conferir a aba Número e retomar a campanha.`;
  }
  if (acao === 'pausar') {
    return `Campanha pausada sozinha: ${fonte} amarela. Confira a aba Número antes de retomar.`;
  }
  return '';
}

export interface CampanhaParaProtecao {
  campanhaId: string;
  contaId: string;
  nomeModelo: string;
  status: string;
}

export interface AcaoAplicadaQualidade {
  campanhaId: string;
  contaId: string;
  nomeModelo: string;
  qualidadeNumero: Qualidade;
  qualidadeModelo: Qualidade;
  qualidade: Qualidade;
  acao: AcaoQualidade;
  aviso: string;
}

export interface DependenciasProtecaoQualidade {
  lerQualidadeNumero(): Promise<Qualidade>;
  lerQualidadeModelo(nomeModelo: string): Promise<Qualidade>;
  listarCampanhas(): Promise<readonly CampanhaParaProtecao[]>;
  aoPausar(campanha: CampanhaParaProtecao, aviso: string): Promise<void>;
  aoParar(campanha: CampanhaParaProtecao, aviso: string): Promise<void>;
}

async function lerComReserva(
  ler: () => Promise<Qualidade>,
): Promise<Qualidade> {
  try {
    return await ler();
  } catch {
    return 'desconhecida';
  }
}

/**
 * Lê a qualidade do Número e de cada Modelo das Campanhas ativas/pausadas
 * e aplica pausa (amarela) ou parada (vermelha). Cada Modelo é lido uma
 * única vez por rodada. Falha de leitura vira `desconhecida` (não bloqueia).
 */
export async function aplicarProtecoesDeQualidade(
  deps: DependenciasProtecaoQualidade,
): Promise<{ qualidadeNumero: Qualidade; acoes: AcaoAplicadaQualidade[] }> {
  const qualidadeNumero = await lerComReserva(() => deps.lerQualidadeNumero());
  const campanhas = await deps.listarCampanhas();

  const qualidadePorModelo = new Map<string, Qualidade>();
  const acoes: AcaoAplicadaQualidade[] = [];

  for (const campanha of campanhas) {
    let qualidadeModelo = qualidadePorModelo.get(campanha.nomeModelo);
    if (qualidadeModelo === undefined) {
      qualidadeModelo = await lerComReserva(() =>
        deps.lerQualidadeModelo(campanha.nomeModelo),
      );
      qualidadePorModelo.set(campanha.nomeModelo, qualidadeModelo);
    }
    const qualidade = piorQualidade(qualidadeNumero, qualidadeModelo);
    const acao = acaoParaQualidade(qualidade);
    const origem = ORDEM[qualidadeNumero] >= ORDEM[qualidadeModelo] ? 'numero' : 'modelo';
    const aviso = avisoParaAcao(acao, origem, campanha.nomeModelo);
    acoes.push({
      campanhaId: campanha.campanhaId,
      contaId: campanha.contaId,
      nomeModelo: campanha.nomeModelo,
      qualidadeNumero,
      qualidadeModelo,
      qualidade,
      acao,
      aviso,
    });

    if (acao === 'parar') {
      await deps.aoParar(campanha, aviso);
    } else if (acao === 'pausar') {
      await deps.aoPausar(campanha, aviso);
    }
  }

  return { qualidadeNumero, acoes };
}
