import type { SupabaseClient } from '@supabase/supabase-js';
import type { ContextoListaLimpa } from './lista-limpa';

/**
 * Telefones e Empresas que a lista limpa tira: "não aceitou contato" e
 * quem recebeu ou vai receber nos últimos 90 dias. O PostgREST do Supabase
 * devolve no máximo `max_rows` linhas (1.000 por padrão) por consulta, então
 * toda leitura pagina com `.range()` até uma página vazia, e os telefones vão
 * em blocos no `.in()` para a URL não estourar. Toda consulta filtra
 * `conta_id`, porque o cliente administrativo ignora o RLS.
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

interface RespostaPagina<T> {
  data: ReadonlyArray<T> | null;
  error: { message: string } | null;
}

type MontarPagina<T> = (
  bloco: readonly string[] | undefined,
  de: number,
  ate: number,
) => PromiseLike<RespostaPagina<T>>;

interface LinhaTelefone {
  telefone_e164?: unknown;
}

interface LinhaEnvioImpedimento extends LinhaTelefone {
  empresa_id?: unknown;
}

function blocos(telefones: Iterable<string> | undefined): Array<readonly string[] | undefined> {
  if (telefones === undefined) return [undefined];
  const unicos = [...new Set(telefones)];
  const resultado: string[][] = [];
  for (let inicio = 0; inicio < unicos.length; inicio += TAMANHO_BLOCO_TELEFONES) {
    resultado.push(unicos.slice(inicio, inicio + TAMANHO_BLOCO_TELEFONES));
  }
  return resultado;
}

async function lerLinhas<T>(
  telefones: Iterable<string> | undefined,
  montar: MontarPagina<T>,
): Promise<T[]> {
  const encontradas: T[] = [];
  for (const bloco of blocos(telefones)) {
    let de = 0;
    for (;;) {
      const { data, error } = await montar(bloco, de, de + TAMANHO_PAGINA - 1);
      if (error) throw new Error(error.message);
      const linhas = data ?? [];
      if (linhas.length === 0) break;
      encontradas.push(...linhas);
      de += linhas.length;
    }
  }
  return encontradas;
}

function extrairTelefones(linhas: ReadonlyArray<LinhaTelefone>): Set<string> {
  const encontrados = new Set<string>();
  for (const linha of linhas) {
    if (typeof linha.telefone_e164 === 'string') encontrados.add(linha.telefone_e164);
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
  return lerLinhas<LinhaTelefone>(telefones, (bloco, de, ate) => {
    let consulta = supabase
      .from('nao_aceitou_contato')
      .select('telefone_e164')
      .eq('conta_id', contaId);
    if (bloco) consulta = consulta.in('telefone_e164', [...bloco]);
    return consulta.order('id').range(de, ate);
  }).then(extrairTelefones);
}

async function enviosRecentes90DiasDaConta(
  supabase: SupabaseClient,
  contaId: string,
  agora: Date,
): Promise<{ telefones: Set<string>; empresas: Set<string> }> {
  const desde = new Date(
    agora.getTime() - DIAS_SEM_REPETIR_ENVIO * 24 * 60 * 60 * 1000,
  ).toISOString();
  const linhas = await lerLinhas<LinhaEnvioImpedimento>(undefined, (_bloco, de, ate) =>
    supabase
      .from('envios')
      .select('telefone_e164,empresa_id')
      .eq('conta_id', contaId)
      .in('status', [...STATUS_ENVIO_RECEBEU_OU_VAI_RECEBER])
      .or(`criado_em.gte.${desde},enviado_em.gte.${desde}`)
      .order('id')
      .range(de, ate),
  );
  const empresas = new Set<string>();
  for (const linha of linhas) {
    if (typeof linha.empresa_id === 'string') empresas.add(linha.empresa_id);
  }
  return { telefones: extrairTelefones(linhas), empresas };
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
  if (telefones === undefined) {
    return enviosRecentes90DiasDaConta(supabase, contaId, agora).then((r) => r.telefones);
  }
  const desde = new Date(
    agora.getTime() - DIAS_SEM_REPETIR_ENVIO * 24 * 60 * 60 * 1000,
  ).toISOString();
  return lerLinhas<LinhaTelefone>(telefones, (bloco, de, ate) => {
    let consulta = supabase
      .from('envios')
      .select('telefone_e164')
      .eq('conta_id', contaId)
      .in('status', [...STATUS_ENVIO_RECEBEU_OU_VAI_RECEBER])
      .or(`criado_em.gte.${desde},enviado_em.gte.${desde}`);
    if (bloco) consulta = consulta.in('telefone_e164', [...bloco]);
    return consulta.order('id').range(de, ate);
  }).then(extrairTelefones);
}

async function empresasComEnvioEmNaoAceitouContato(
  supabase: SupabaseClient,
  contaId: string,
  telefones: ReadonlySet<string>,
): Promise<Set<string>> {
  if (telefones.size === 0) return new Set();
  const linhas = await lerLinhas<LinhaEnvioImpedimento>(telefones, (bloco, de, ate) =>
    supabase
      .from('envios')
      .select('empresa_id')
      .eq('conta_id', contaId)
      .in('telefone_e164', [...(bloco ?? [])])
      .order('id')
      .range(de, ate),
  );
  const empresas = new Set<string>();
  for (const linha of linhas) {
    if (typeof linha.empresa_id === 'string') empresas.add(linha.empresa_id);
  }
  return empresas;
}

/**
 * Contexto completo da Lista limpa de uma Conta: impede pelo telefone atual
 * e também pela Empresa (id), para que um celular novo não libere quem já
 * recebeu nos últimos 90 dias nem quem está em "não aceitou contato".
 */
export async function contextoListaLimpa(
  supabase: SupabaseClient,
  contaId: string,
  agora: Date = new Date(),
): Promise<ContextoListaLimpa> {
  const [recentes, naoAceitouContato] = await Promise.all([
    enviosRecentes90DiasDaConta(supabase, contaId, agora),
    telefonesEmNaoAceitouContato(supabase, contaId),
  ]);
  const empresasNaoAceitouContato = await empresasComEnvioEmNaoAceitouContato(
    supabase,
    contaId,
    naoAceitouContato,
  );
  return {
    telefonesRecentes90Dias: recentes.telefones,
    empresasRecentes90Dias: recentes.empresas,
    naoAceitouContato,
    empresasNaoAceitouContato,
  };
}
