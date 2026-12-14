import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Telefones que a lista limpa tira: "não aceitou contato" e quem recebeu
 * ou vai receber nos últimos 90 dias. O PostgREST do Supabase devolve no
 * máximo `max_rows` linhas (1.000 por padrão) por consulta, então toda
 * leitura pagina com `.range()` até uma página vazia, e os telefones vão
 * em blocos no `.in()` para a URL não estourar.
 */

export const STATUS_ENVIO_RECEBEU_OU_VAI_RECEBER: readonly string[] = [
  'na_fila',
  'enviando',
  'enviada',
  'entregue',
  'lida',
  'respondida',
  'incerto',
];

export const DIAS_SEM_REPETIR_ENVIO = 90;
export const TAMANHO_BLOCO_TELEFONES = 200;
export const TAMANHO_PAGINA = 1000;

interface RespostaPagina {
  data: ReadonlyArray<{ telefone_e164?: unknown }> | null;
  error: { message: string } | null;
}

type MontarPagina = (
  bloco: readonly string[] | undefined,
  de: number,
  ate: number,
) => PromiseLike<RespostaPagina>;

function blocos(telefones: Iterable<string> | undefined): Array<readonly string[] | undefined> {
  if (telefones === undefined) return [undefined];
  const unicos = [...new Set(telefones)];
  const resultado: string[][] = [];
  for (let inicio = 0; inicio < unicos.length; inicio += TAMANHO_BLOCO_TELEFONES) {
    resultado.push(unicos.slice(inicio, inicio + TAMANHO_BLOCO_TELEFONES));
  }
  return resultado;
}

async function lerTelefones(
  telefones: Iterable<string> | undefined,
  montar: MontarPagina,
): Promise<Set<string>> {
  const encontrados = new Set<string>();
  for (const bloco of blocos(telefones)) {
    let de = 0;
    for (;;) {
      const { data, error } = await montar(bloco, de, de + TAMANHO_PAGINA - 1);
      if (error) throw new Error(error.message);
      const linhas = data ?? [];
      if (linhas.length === 0) break;
      for (const linha of linhas) {
        if (typeof linha.telefone_e164 === 'string') encontrados.add(linha.telefone_e164);
      }
      de += linhas.length;
    }
  }
  return encontrados;
}

/**
 * Telefones (E.164) da Conta em "não aceitou contato". Com `telefones`,
 * consulta só esses; sem, lê a tabela inteira da Conta.
 */
export function telefonesEmNaoAceitouContato(
  supabase: SupabaseClient,
  contaId: string,
  telefones?: Iterable<string>,
): Promise<Set<string>> {
  return lerTelefones(telefones, (bloco, de, ate) => {
    let consulta = supabase
      .from('nao_aceitou_contato')
      .select('telefone_e164')
      .eq('conta_id', contaId);
    if (bloco) consulta = consulta.in('telefone_e164', [...bloco]);
    return consulta.order('id').range(de, ate);
  });
}

/**
 * Telefones (E.164) da Conta com envio que saiu ou ainda vai sair
 * (`STATUS_ENVIO_RECEBEU_OU_VAI_RECEBER`) criado ou enviado nos últimos
 * 90 dias. Com `telefones`, consulta só esses; sem, lê todos da Conta.
 */
export function telefonesRecentes90Dias(
  supabase: SupabaseClient,
  contaId: string,
  telefones?: Iterable<string>,
  agora: Date = new Date(),
): Promise<Set<string>> {
  const desde = new Date(
    agora.getTime() - DIAS_SEM_REPETIR_ENVIO * 24 * 60 * 60 * 1000,
  ).toISOString();
  return lerTelefones(telefones, (bloco, de, ate) => {
    let consulta = supabase
      .from('envios')
      .select('telefone_e164')
      .eq('conta_id', contaId)
      .in('status', [...STATUS_ENVIO_RECEBEU_OU_VAI_RECEBER])
      .or(`criado_em.gte.${desde},enviado_em.gte.${desde}`);
    if (bloco) consulta = consulta.in('telefone_e164', [...bloco]);
    return consulta.order('id').range(de, ate);
  });
}
