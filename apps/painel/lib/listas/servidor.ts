import 'server-only';

import { normalizarTelefoneBrasil } from '@4zap/empresas';
import { createAdminClient } from '@/lib/supabase/server-admin';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import {
  gravarEmpresas,
  linhaDoCsvParaSalvar,
  linhasDeEmpresasParaGravar,
} from '@/lib/empresas/linhas';
import { analisarCsv, type EmpresaDoCsv, type ResultadoAnaliseCsv } from './csv';
import { telefonesEmNaoAceitouContato, telefonesRecentes90Dias } from './impedimentos';
import {
  aplicarListaLimpa,
  celularValido,
  ROTULOS_REGRAS_LISTA_LIMPA,
  type EmpresaParaListaLimpa,
  type RegraListaLimpa,
  type ResultadoListaLimpa,
} from './lista-limpa';

export { obterContaIdDoUsuario };

// Código de servidor da aba Listas: resolve a Conta do usuário e grava
// sempre filtrando por conta_id (o cliente administrativo ignora o RLS).

interface LinhaEmpresa {
  id: string;
  cnpj: string;
  razao_social: string;
  nome_fantasia: string | null;
  cidade: string;
  uf: string;
  situacao_codigo: string;
  situacao: string;
  celular: string | null;
  eh_mei: boolean | null;
}

function paraEmpresaDaLista(linha: LinhaEmpresa): EmpresaParaListaLimpa {
  return {
    cnpj: linha.cnpj,
    razaoSocial: linha.razao_social,
    celular: linha.celular,
    situacaoCodigo: linha.situacao_codigo,
    situacao: linha.situacao,
    ehMei: linha.eh_mei,
  };
}

const TAMANHO_PAGINA = 1000;
const TAMANHO_BLOCO_IDS = 200;
const CAMPOS_EMPRESA =
  'id,cnpj,razao_social,nome_fantasia,cidade,uf,situacao_codigo,situacao,celular,eh_mei';

interface LinhaLista {
  id: string;
  nome: string;
  criado_em: string;
}

interface LinhaVinculoLista {
  lista_id: string;
  empresa_id: string;
}

interface RespostaPagina<T> {
  data: T[] | null;
  error: { message: string; code?: string } | null;
}

/**
 * O PostgREST devolve no máximo 1.000 linhas por consulta. Lê páginas até
 * a última incompleta; a ordenação estável de quem chama evita repetir ou
 * pular linhas entre páginas.
 */
async function lerPaginas<T>(
  montar: (de: number, ate: number) => PromiseLike<RespostaPagina<T>>,
): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ;) {
    const { data, error } = await montar(de, de + TAMANHO_PAGINA - 1);
    if (error) throw new Error(error.message);
    const pagina = data ?? [];
    linhas.push(...pagina);
    if (pagina.length < TAMANHO_PAGINA) break;
    de += pagina.length;
  }
  return linhas;
}

export interface RemovidaPorRegraLista {
  regra: RegraListaLimpa;
  quantidade: number;
}

export interface ListaResumo {
  id: string;
  nome: string;
  criadoEm: string;
  quantidadeEmpresas: number;
  prontas: number;
  removidas: RemovidaPorRegraLista[];
}

/**
 * Listas da Conta com a quantidade de empresas, quantas estão prontas
 * (Lista limpa) e quantas saíram por cada regra. Os telefones recentes e o
 * "não aceitou contato" são lidos uma vez por pedido, sempre com conta_id.
 */
export async function listarListasDaConta(contaId: string): Promise<ListaResumo[]> {
  const supabase = createAdminClient();
  const [listas, vinculos, empresas, naoAceitou, recentes] = await Promise.all([
    lerPaginas<LinhaLista>((de, ate) =>
      supabase
        .from('listas')
        .select('id,nome,criado_em')
        .eq('conta_id', contaId)
        .order('criado_em', { ascending: false })
        .order('id', { ascending: true })
        .range(de, ate),
    ),
    lerPaginas<LinhaVinculoLista>((de, ate) =>
      supabase
        .from('lista_empresas')
        .select('lista_id,empresa_id')
        .eq('conta_id', contaId)
        .order('lista_id', { ascending: true })
        .order('empresa_id', { ascending: true })
        .range(de, ate),
    ),
    lerPaginas<LinhaEmpresa>((de, ate) =>
      supabase
        .from('empresas')
        .select(CAMPOS_EMPRESA)
        .eq('conta_id', contaId)
        .order('id', { ascending: true })
        .range(de, ate),
    ),
    telefonesEmNaoAceitouContato(supabase, contaId),
    telefonesRecentes90Dias(supabase, contaId),
  ]);

  const empresasPorId = new Map<string, LinhaEmpresa>();
  for (const empresa of empresas) empresasPorId.set(empresa.id, empresa);
  const idsPorLista = new Map<string, string[]>();
  for (const vinculo of vinculos) {
    const ids = idsPorLista.get(vinculo.lista_id) ?? [];
    ids.push(vinculo.empresa_id);
    idsPorLista.set(vinculo.lista_id, ids);
  }
  const contexto = { telefonesRecentes90Dias: recentes, naoAceitouContato: naoAceitou };

  return listas.map((lista) => {
    const ids = idsPorLista.get(lista.id) ?? [];
    const empresasDaLista = ids
      .map((id) => empresasPorId.get(id))
      .filter((linha): linha is LinhaEmpresa => linha !== undefined)
      .map(paraEmpresaDaLista);
    const resultado = aplicarListaLimpa(empresasDaLista, contexto);
    const removidas = (Object.keys(ROTULOS_REGRAS_LISTA_LIMPA) as RegraListaLimpa[])
      .map((regra) => ({ regra, quantidade: resultado.removidasPorRegra[regra] }))
      .filter(({ quantidade }) => quantidade > 0);
    return {
      id: lista.id,
      nome: lista.nome,
      criadoEm: lista.criado_em,
      quantidadeEmpresas: ids.length,
      prontas: resultado.limpas.length,
      removidas,
    };
  });
}

async function obterIdsEmpresasDaLista(
  supabase: ReturnType<typeof createAdminClient>,
  contaId: string,
  listaId: string,
): Promise<string[]> {
  const vinculos = await lerPaginas<{ empresa_id: string }>((de, ate) =>
    supabase
      .from('lista_empresas')
      .select('empresa_id')
      .eq('conta_id', contaId)
      .eq('lista_id', listaId)
      .order('empresa_id', { ascending: true })
      .range(de, ate),
  );
  return vinculos.map((vinculo) => vinculo.empresa_id);
}

async function obterEmpresasDaLista(contaId: string, listaId: string): Promise<LinhaEmpresa[]> {
  const supabase = createAdminClient();
  const ids = await obterIdsEmpresasDaLista(supabase, contaId, listaId);
  const unicos = [...new Set(ids)];
  const empresas: LinhaEmpresa[] = [];
  for (let inicio = 0; inicio < unicos.length; inicio += TAMANHO_BLOCO_IDS) {
    const bloco = unicos.slice(inicio, inicio + TAMANHO_BLOCO_IDS);
    const paginas = await lerPaginas<LinhaEmpresa>((de, ate) =>
      supabase
        .from('empresas')
        .select(CAMPOS_EMPRESA)
        .eq('conta_id', contaId)
        .in('id', bloco)
        .order('id', { ascending: true })
        .range(de, ate),
    );
    empresas.push(...paginas);
  }
  return empresas;
}

/** Telefones da Conta em "não aceitou contato" (E.164); com `telefones`, só esses. */
export function obterTelefonesNaoAceitouContato(
  contaId: string,
  telefones?: Iterable<string>,
): Promise<ReadonlySet<string>> {
  return telefonesEmNaoAceitouContato(createAdminClient(), contaId, telefones);
}

/** Telefones da Conta que receberam ou vão receber nos últimos 90 dias; com `telefones`, só esses. */
export function obterTelefonesRecentes90Dias(
  contaId: string,
  telefones?: Iterable<string>,
): Promise<ReadonlySet<string>> {
  return telefonesRecentes90Dias(createAdminClient(), contaId, telefones);
}

export interface PreviaListaLimpa {
  listaId: string;
  totalNaLista: number;
  limpas: EmpresaParaListaLimpa[];
  removidasPorRegra: Array<{ regra: RegraListaLimpa; rotulo: string; quantidade: number }>;
  meiNaoChecado: number;
}

/** Aplica a lista limpa numa lista da Conta e devolve as contagens por regra. */
export async function previaListaLimpa(
  contaId: string,
  listaId: string,
): Promise<PreviaListaLimpa> {
  const linhas = await obterEmpresasDaLista(contaId, listaId);
  const empresas = linhas.map(paraEmpresaDaLista);
  const telefones = empresas
    .map(celularValido)
    .filter((celular): celular is string => celular !== undefined);
  const [naoAceitou, recentes] = await Promise.all([
    obterTelefonesNaoAceitouContato(contaId, telefones),
    obterTelefonesRecentes90Dias(contaId, telefones),
  ]);
  const resultado: ResultadoListaLimpa = aplicarListaLimpa(empresas, {
    telefonesRecentes90Dias: recentes,
    naoAceitouContato: naoAceitou,
  });
  return {
    listaId,
    totalNaLista: empresas.length,
    limpas: resultado.limpas,
    removidasPorRegra: (Object.keys(ROTULOS_REGRAS_LISTA_LIMPA) as RegraListaLimpa[]).map(
      (regra) => ({
        regra,
        rotulo: ROTULOS_REGRAS_LISTA_LIMPA[regra],
        quantidade: resultado.removidasPorRegra[regra],
      }),
    ),
    meiNaoChecado: resultado.meiNaoChecado,
  };
}

async function gravarEmpresasNaLista(
  contaId: string,
  nomeLista: string,
  empresas: EmpresaDoCsv[],
): Promise<{ listaId: string; nome: string; quantidade: number }> {
  const supabase = createAdminClient();
  const linhas = linhasDeEmpresasParaGravar(
    contaId,
    empresas.map(linhaDoCsvParaSalvar),
    new Date(),
  );
  const idsEmpresas = await gravarEmpresas(supabase, linhas);
  const { data: lista, error: erroLista } = await supabase
    .from('listas')
    .insert({ conta_id: contaId, nome: nomeLista })
    .select('id,nome')
    .single();
  if (erroLista || !lista) {
    throw new Error(erroLista?.message ?? 'Não foi possível criar a lista.');
  }
  const vinculos = idsEmpresas.map((empresaId) => ({
    conta_id: contaId,
    lista_id: lista.id as string,
    empresa_id: empresaId,
  }));
  const { error: erroVinculos } = await supabase
    .from('lista_empresas')
    .upsert(vinculos, { onConflict: 'lista_id,empresa_id', ignoreDuplicates: true });
  if (erroVinculos) throw new Error(erroVinculos.message);
  return { listaId: lista.id as string, nome: lista.nome as string, quantidade: vinculos.length };
}

export interface ResultadoImportacaoCsv extends ResultadoAnaliseCsv {
  listaId: string;
  nomeLista: string;
  quantidadeImportada: number;
}

/** Importa o CSV já analisado: grava as aceitas numa Lista nova da Conta. */
export async function importarCsv(
  contaId: string,
  nomeLista: string,
  textoCsv: string,
): Promise<ResultadoImportacaoCsv> {
  const analise = analisarCsv(textoCsv);
  if (analise.aceitas.length === 0) {
    throw new Error('Nenhuma linha válida para importar: confira as linhas recusadas.');
  }
  const gravada = await gravarEmpresasNaLista(contaId, nomeLista, analise.aceitas);
  return {
    ...analise,
    listaId: gravada.listaId,
    nomeLista: gravada.nome,
    quantidadeImportada: gravada.quantidade,
  };
}

/** Salva a lista limpa (recalculada no servidor) como uma Lista nova. */
export async function salvarListaLimpa(
  contaId: string,
  listaIdOrigem: string,
  nomeLista: string,
): Promise<PreviaListaLimpa & { nomeLista: string }> {
  const previa = await previaListaLimpa(contaId, listaIdOrigem);
  if (previa.limpas.length === 0) {
    throw new Error('A lista limpa está vazia: nenhuma empresa passou pelas regras.');
  }
  const cnpjs = new Set(previa.limpas.map((empresa) => empresa.cnpj));
  const linhas = await obterEmpresasDaLista(contaId, listaIdOrigem);
  const aceitas: EmpresaDoCsv[] = linhas
    .filter((linha) => cnpjs.has(linha.cnpj))
    .map((linha) => {
      const base: EmpresaDoCsv = {
        cnpj: linha.cnpj,
        razaoSocial: linha.razao_social,
        celular: linha.celular ?? '',
        cidade: linha.cidade,
        uf: linha.uf,
        situacaoCodigo: linha.situacao_codigo,
        situacao: linha.situacao,
        ehMei: linha.eh_mei,
      };
      return linha.nome_fantasia ? { ...base, nomeFantasia: linha.nome_fantasia } : base;
    })
    .filter((empresa) => empresa.celular.length > 0);
  const gravada = await gravarEmpresasNaLista(contaId, nomeLista, aceitas);
  return { ...previa, listaId: gravada.listaId, nomeLista };
}

export const MAX_LISTAS_UNIAO = 20;

export interface ListaUniao {
  id: string;
  nome: string;
  quantidadeEmpresas: number;
}

/**
 * Cria uma Lista nova com as Empresas distintas das Listas escolhidas,
 * todas da mesma Conta. Validação recusa nome vazio, nenhuma Lista, mais
 * de 20 Listas ou Lista de outra Conta antes de gravar qualquer coisa.
 */
export async function criarListaUniao(
  contaId: string,
  nome: string,
  listaIds: string[],
): Promise<ListaUniao> {
  const nomeLimpo = nome.trim();
  if (nomeLimpo.length === 0) {
    throw new Error('Dê um nome para a lista.');
  }
  const ids = [...new Set(listaIds.map((id) => id.trim()).filter((id) => id.length > 0))];
  if (ids.length === 0) {
    throw new Error('Escolha ao menos uma lista para unir.');
  }
  if (ids.length > MAX_LISTAS_UNIAO) {
    throw new Error(`Escolha no máximo ${MAX_LISTAS_UNIAO} listas para unir.`);
  }

  const supabase = createAdminClient();
  const { data: listas, error: erroListas } = await supabase
    .from('listas')
    .select('id')
    .eq('conta_id', contaId)
    .in('id', ids);
  if (erroListas) {
    if (erroListas.code === '22P02') {
      throw new Error('Uma ou mais listas não pertencem à sua Conta.');
    }
    throw new Error(erroListas.message);
  }
  if ((listas ?? []).length !== ids.length) {
    throw new Error('Uma ou mais listas não pertencem à sua Conta.');
  }

  const vinculos = await lerPaginas<{ empresa_id: string }>((de, ate) =>
    supabase
      .from('lista_empresas')
      .select('empresa_id')
      .eq('conta_id', contaId)
      .in('lista_id', ids)
      .order('lista_id', { ascending: true })
      .order('empresa_id', { ascending: true })
      .range(de, ate),
  );
  const empresaIds = [...new Set(vinculos.map((vinculo) => vinculo.empresa_id))];

  const { data: lista, error: erroLista } = await supabase
    .from('listas')
    .insert({ conta_id: contaId, nome: nomeLimpo })
    .select('id,nome')
    .single();
  if (erroLista || !lista) {
    throw new Error(erroLista?.message ?? 'Não foi possível criar a lista.');
  }
  const listaId = lista.id as string;
  if (empresaIds.length > 0) {
    const linhasVinculo = empresaIds.map((empresaId) => ({
      conta_id: contaId,
      lista_id: listaId,
      empresa_id: empresaId,
    }));
    const { error: erroVinculos } = await supabase
      .from('lista_empresas')
      .upsert(linhasVinculo, { onConflict: 'lista_id,empresa_id', ignoreDuplicates: true });
    if (erroVinculos) {
      await supabase.from('listas').delete().eq('conta_id', contaId).eq('id', listaId);
      throw new Error(erroVinculos.message);
    }
  }
  return { id: listaId, nome: lista.nome as string, quantidadeEmpresas: empresaIds.length };
}

export interface LinhaNaoAceitou {
  id: string;
  telefoneE164: string;
  motivo: string;
  criadoEm: string;
}

export async function listarNaoAceitouContato(contaId: string): Promise<LinhaNaoAceitou[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('nao_aceitou_contato')
    .select('id,telefone_e164,motivo,criado_em')
    .eq('conta_id', contaId)
    .order('criado_em', { ascending: false });
  if (error || !data) {
    throw new Error(error?.message ?? 'Não foi possível listar "não aceitou contato".');
  }
  return data.map((linha) => ({
    id: linha.id as string,
    telefoneE164: linha.telefone_e164 as string,
    motivo: linha.motivo as string,
    criadoEm: linha.criado_em as string,
  }));
}

/**
 * Põe um telefone em "não aceitou contato". Entrada silenciosa: nenhuma
 * mensagem é enviada para a pessoa (nem aqui, nem em lugar nenhum).
 */
export async function adicionarNaoAceitouContato(
  contaId: string,
  telefoneBruto: string,
  motivo: string,
): Promise<LinhaNaoAceitou> {
  const normalizado = normalizarTelefoneBrasil(telefoneBruto);
  if (normalizado === undefined || !normalizado.ehCelular) {
    throw new Error('Informe um celular válido para pôr em "não aceitou contato".');
  }
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('nao_aceitou_contato')
    .upsert(
      { conta_id: contaId, telefone_e164: normalizado.e164, motivo: motivo.trim() },
      { onConflict: 'conta_id,telefone_e164', ignoreDuplicates: true },
    )
    .select('id,telefone_e164,motivo,criado_em')
    .single();
  if (error || !data) {
    // Já estava na lista (ignoreDuplicates não devolve linha): lê a existente.
    const { data: existente } = await supabase
      .from('nao_aceitou_contato')
      .select('id,telefone_e164,motivo,criado_em')
      .eq('conta_id', contaId)
      .eq('telefone_e164', normalizado.e164)
      .maybeSingle();
    if (!existente) {
      throw new Error(error?.message ?? 'Não foi possível adicionar a "não aceitou contato".');
    }
    return {
      id: existente.id as string,
      telefoneE164: existente.telefone_e164 as string,
      motivo: existente.motivo as string,
      criadoEm: existente.criado_em as string,
    };
  }
  return {
    id: data.id as string,
    telefoneE164: data.telefone_e164 as string,
    motivo: data.motivo as string,
    criadoEm: data.criado_em as string,
  };
}
