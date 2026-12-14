import 'server-only';

import { normalizarTelefoneBrasil } from '@4zap/empresas';
import { createAdminClient } from '@/lib/supabase/server-admin';
import { obterContaIdDoUsuario } from '@/lib/empresas/servidor';
import { analisarCsv, type EmpresaDoCsv, type ResultadoAnaliseCsv } from './csv';
import {
  aplicarListaLimpa,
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

export interface ListaResumo {
  id: string;
  nome: string;
  criadoEm: string;
  quantidadeEmpresas: number;
}

/** Listas da Conta com a quantidade de empresas de cada uma. */
export async function listarListasDaConta(contaId: string): Promise<ListaResumo[]> {
  const supabase = createAdminClient();
  const { data: listas, error } = await supabase
    .from('listas')
    .select('id,nome,criado_em')
    .eq('conta_id', contaId)
    .order('criado_em', { ascending: false });
  if (error || !listas) {
    throw new Error(error?.message ?? 'Não foi possível listar as listas.');
  }
  const { data: vinculos } = await supabase
    .from('lista_empresas')
    .select('lista_id')
    .eq('conta_id', contaId);
  const contagem = new Map<string, number>();
  for (const vinculo of vinculos ?? []) {
    const listaId = vinculo.lista_id as string;
    contagem.set(listaId, (contagem.get(listaId) ?? 0) + 1);
  }
  return listas.map((lista) => ({
    id: lista.id as string,
    nome: lista.nome as string,
    criadoEm: lista.criado_em as string,
    quantidadeEmpresas: contagem.get(lista.id as string) ?? 0,
  }));
}

async function obterEmpresasDaLista(contaId: string, listaId: string): Promise<LinhaEmpresa[]> {
  const supabase = createAdminClient();
  const { data: vinculos, error: erroVinculos } = await supabase
    .from('lista_empresas')
    .select('empresa_id')
    .eq('conta_id', contaId)
    .eq('lista_id', listaId);
  if (erroVinculos) throw new Error(erroVinculos.message);
  const ids = (vinculos ?? []).map((vinculo) => vinculo.empresa_id as string);
  if (ids.length === 0) return [];
  const { data: empresas, error } = await supabase
    .from('empresas')
    .select('id,cnpj,razao_social,nome_fantasia,cidade,uf,situacao_codigo,situacao,celular,eh_mei')
    .eq('conta_id', contaId)
    .in('id', ids);
  if (error || !empresas) {
    throw new Error(error?.message ?? 'Não foi possível ler as empresas da lista.');
  }
  return empresas as unknown as LinhaEmpresa[];
}

/** Telefones da Conta que estão em "não aceitou contato" (E.164). */
export async function obterTelefonesNaoAceitouContato(
  contaId: string,
): Promise<ReadonlySet<string>> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('nao_aceitou_contato')
    .select('telefone_e164')
    .eq('conta_id', contaId);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((linha) => linha.telefone_e164 as string));
}

/**
 * Telefones (E.164) da Conta que receberam mensagem nos últimos 90 dias,
 * lidos da tabela de envios (aba Campanhas): uma linha enviada, entregue,
 * lida ou respondida com `enviado_em` dentro da janela.
 */
export async function obterTelefonesRecentes90Dias(contaId: string): Promise<ReadonlySet<string>> {
  const supabase = createAdminClient();
  const desde = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('envios')
    .select('telefone_e164')
    .eq('conta_id', contaId)
    .in('status', ['enviada', 'entregue', 'lida', 'respondida'])
    .gte('enviado_em', desde);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((linha) => linha.telefone_e164 as string));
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
  const [naoAceitou, recentes] = await Promise.all([
    obterTelefonesNaoAceitouContato(contaId),
    obterTelefonesRecentes90Dias(contaId),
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
  const linhas = empresas.map((empresa) => ({
    conta_id: contaId,
    cnpj: empresa.cnpj,
    razao_social: empresa.razaoSocial,
    nome_fantasia: empresa.nomeFantasia ?? null,
    atividade_codigo: '',
    atividade_descricao: '',
    cidade: empresa.cidade,
    uf: empresa.uf,
    situacao_codigo: empresa.situacaoCodigo,
    situacao: empresa.situacao,
    celular: empresa.celular,
    eh_mei: empresa.ehMei,
    atualizado_em: new Date().toISOString(),
  }));
  const { data: gravadas, error: erroEmpresas } = await supabase
    .from('empresas')
    .upsert(linhas, { onConflict: 'conta_id,cnpj' })
    .select('id');
  if (erroEmpresas || !gravadas) {
    throw new Error(erroEmpresas?.message ?? 'Não foi possível salvar as empresas.');
  }
  const { data: lista, error: erroLista } = await supabase
    .from('listas')
    .insert({ conta_id: contaId, nome: nomeLista })
    .select('id,nome')
    .single();
  if (erroLista || !lista) {
    throw new Error(erroLista?.message ?? 'Não foi possível criar a lista.');
  }
  const vinculos = gravadas.map((linha) => ({
    conta_id: contaId,
    lista_id: lista.id as string,
    empresa_id: linha.id as string,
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
  await gravarEmpresasNaLista(contaId, nomeLista, aceitas);
  return { ...previa, nomeLista };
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
