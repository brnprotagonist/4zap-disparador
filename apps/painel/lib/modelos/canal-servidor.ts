import 'server-only';

import { configuracaoKapsoDeAmbiente, criarCanalKapso, type CanalWhatsApp } from '@4zap/whatsapp';
import type { ModoCanal } from '@4zap/whatsapp';

/**
 * Monta o canal de WhatsApp no servidor. No Modo sandbox o canal é `null`:
 * a criação do Modelo é simulada e nenhuma rede é chamada (ver servico.ts).
 */
export function obterCanalEModo(): { canal: CanalWhatsApp | null; modo: ModoCanal } {
  const configuracao = configuracaoKapsoDeAmbiente(process.env);
  if (configuracao.modo === 'sandbox') {
    return { canal: null, modo: 'sandbox' };
  }
  return { canal: criarCanalKapso(configuracao), modo: configuracao.modo };
}
