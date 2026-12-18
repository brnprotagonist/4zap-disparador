import 'server-only';

import type { LojaIdempotencia, RegistroEnvio } from '@4zap/whatsapp';
import type { createAdminClient } from '@/lib/supabase/server-admin';
import type { createSupabaseServerClient } from '@/lib/supabase/server';

type ClienteAdmin = ReturnType<typeof createAdminClient>;
type ClienteSupabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type ClienteBanco = ClienteAdmin | ClienteSupabase;

/**
 * Loja de idempotência respaldada pela tabela `envios`: a chave de cada
 * mensagem mora na própria linha da fila, e `id_mensagem_externo` prova
 * que o canal já aceitou o envio. Se o processo cair entre o envio e a
 * gravação do status, a próxima rodada encontra o registro aqui e não
 * chama a rede de novo (ver lib/fila/processar.ts). Erro de banco na
 * leitura lança: "não sei" nunca vale como "não enviado".
 */
export function criarLojaIdempotenciaBanco(supabase: ClienteBanco): LojaIdempotencia {
  return {
    async obter(chaveIdempotencia: string): Promise<RegistroEnvio | undefined> {
      const { data, error } = await supabase
        .from('envios')
        .select('id_mensagem_externo,telefone_e164')
        .eq('chave_idempotencia', chaveIdempotencia)
        .maybeSingle();
      if (error) throw new Error(`Não foi possível ler a prova do envio: ${error.message}`);
      if (!data) return undefined;
      const linha = data as { id_mensagem_externo?: unknown; telefone_e164?: unknown };
      if (typeof linha.id_mensagem_externo !== 'string' || linha.id_mensagem_externo.length === 0) {
        return undefined;
      }
      return {
        chaveIdempotencia,
        idMensagem: linha.id_mensagem_externo,
        destino: typeof linha.telefone_e164 === 'string' ? linha.telefone_e164 : '',
      };
    },
    async guardar(registro: RegistroEnvio): Promise<void> {
      const { error } = await supabase
        .from('envios')
        .update({ id_mensagem_externo: registro.idMensagem })
        .eq('chave_idempotencia', registro.chaveIdempotencia);
      if (error) throw new Error(error.message);
    },
  };
}
