import 'server-only';

import {
  configuracaoKapsoDeAmbiente,
  criarCanalKapso,
  type CanalWhatsApp,
  type ConfiguracaoKapso,
  type ModoCanal,
} from '@4zap/whatsapp';

/**
 * Mensagem que pode chegar à tela. O motivo técnico (a criação real na Meta
 * exige autorização do Brian e `KAPSO_CRIAR_MODELO_REAL=autorizado`) fica só
 * neste comentário e no servidor.
 */
export const ERRO_CRIACAO_SEM_AUTORIZACAO =
  'A criação de mensagens reais ainda não está liberada nesta conta.';

/** Mesmo canal, mas `criarModelo` recusa antes de qualquer rede. */
function semCriacaoDeModelo(canal: CanalWhatsApp): CanalWhatsApp {
  return {
    enviarModelo: (entrada) => canal.enviarModelo(entrada),
    enviarTextoLivre: (entrada) => canal.enviarTextoLivre(entrada),
    enviarImagemLivre: (entrada) => canal.enviarImagemLivre(entrada),
    criarModelo: () => Promise.reject(new Error(ERRO_CRIACAO_SEM_AUTORIZACAO)),
    lerModelo: (nome) => canal.lerModelo(nome),
    lerQualidadeNumero: () => canal.lerQualidadeNumero(),
    lerUsoMes: (entrada) => canal.lerUsoMes(entrada),
  };
}

/**
 * Monta o canal a partir do ambiente. No Modo sandbox o canal é `null`:
 * a criação do Modelo é simulada e nenhuma rede é chamada (ver servico.ts).
 * Em produção, criar Modelo na Meta exige também
 * `KAPSO_CRIAR_MODELO_REAL=autorizado` (AGENTS.md, Autorização).
 */
export function montarCanalEModo(
  ambiente: Readonly<Record<string, string | undefined>>,
  criar: (configuracao: ConfiguracaoKapso) => CanalWhatsApp = criarCanalKapso,
): { canal: CanalWhatsApp | null; modo: ModoCanal } {
  const configuracao = configuracaoKapsoDeAmbiente(ambiente);
  if (configuracao.modo === 'sandbox') {
    return { canal: null, modo: 'sandbox' };
  }
  const canal = criar(configuracao);
  if (ambiente.KAPSO_CRIAR_MODELO_REAL === 'autorizado') {
    return { canal, modo: configuracao.modo };
  }
  return { canal: semCriacaoDeModelo(canal), modo: configuracao.modo };
}

export function obterCanalEModo(): { canal: CanalWhatsApp | null; modo: ModoCanal } {
  return montarCanalEModo(process.env);
}
