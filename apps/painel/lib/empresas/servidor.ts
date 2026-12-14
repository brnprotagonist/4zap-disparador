import 'server-only';

import {
  ClienteCnpja,
  ClienteIaFiltros,
  configuracaoCnpjaDeAmbiente,
  configuracaoIaDeAmbiente,
  type EmpresaEncontrada,
} from '@4zap/empresas';
import { createAdminClient } from '@/lib/supabase/server-admin';

// Código de servidor da Busca de empresas: resolve a Conta do usuário,
// fala com o CNPJá/IA só aqui (nunca no navegador) e grava empresas e
// listas sempre filtrando por conta_id. O cliente administrativo ignora
// o RLS, por isso toda consulta leva conta_id explicitamente.

let clienteCnpjaCache: ClienteCnpja | undefined;
let clienteIaCache: ClienteIaFiltros | undefined;

export function obterClienteCnpja(): ClienteCnpja {
  clienteCnpjaCache ??= new ClienteCnpja(configuracaoCnpjaDeAmbiente(process.env));
  return clienteCnpjaCache;
}

export function obterClienteIaFiltros(): ClienteIaFiltros {
  clienteIaCache ??= new ClienteIaFiltros(configuracaoIaDeAmbiente(process.env));
  return clienteIaCache;
}

/** Conta do usuário logado (vínculo em conta_usuarios), ou null se não houver. */
export async function obterContaIdDoUsuario(userId: string): Promise<string | null> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('conta_usuarios')
    .select('conta_id')
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  return data.conta_id as string;
}

export interface LinhaEmpresaParaSalvar {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  atividadeCodigo: string;
  atividadeDescricao: string;
  cidade: string;
  uf: string;
  situacaoCodigo: string;
  situacao: string;
  celular?: string;
}

/** Valida o formato de empresas vindas do formulário; descarta o que não presta. */
export function validarEmpresasParaSalvar(bruto: unknown): LinhaEmpresaParaSalvar[] {
  if (!Array.isArray(bruto)) return [];
  const validas: LinhaEmpresaParaSalvar[] = [];
  for (const item of bruto) {
    if (typeof item !== 'object' || item === null) continue;
    const registro = item as Record<string, unknown>;
    const texto = (campo: string): string =>
      typeof registro[campo] === 'string' ? (registro[campo] as string) : '';
    const cnpj = texto('cnpj').replace(/\D/g, '');
    if (cnpj.length !== 14 || texto('razaoSocial').length === 0) continue;
    const nomeFantasia = texto('nomeFantasia');
    const celular = texto('celular');
    validas.push({
      cnpj,
      razaoSocial: texto('razaoSocial'),
      ...(nomeFantasia.length > 0 ? { nomeFantasia } : {}),
      atividadeCodigo: texto('atividadeCodigo'),
      atividadeDescricao: texto('atividadeDescricao'),
      cidade: texto('cidade'),
      uf: texto('uf'),
      situacaoCodigo: texto('situacaoCodigo'),
      situacao: texto('situacao'),
      ...(celular.length > 0 ? { celular } : {}),
    });
  }
  return validas;
}

export interface ResultadoSalvarLista {
  listaId: string;
  nome: string;
  quantidade: number;
}

/**
 * Grava as empresas (únicas por Conta+CNPJ) e a Lista com o vínculo,
 * tudo com conta_id. Repetir a mesma empresa atualiza os dados dela.
 */
export async function salvarEmpresasNaLista(
  contaId: string,
  nomeLista: string,
  empresas: EmpresaEncontrada[],
): Promise<ResultadoSalvarLista> {
  const supabase = createAdminClient();
  const linhas = empresas.map((empresa) => ({
    conta_id: contaId,
    cnpj: empresa.cnpj,
    razao_social: empresa.razaoSocial,
    nome_fantasia: empresa.nomeFantasia ?? null,
    atividade_codigo: empresa.atividadeCodigo,
    atividade_descricao: empresa.atividadeDescricao,
    cidade: empresa.cidade,
    uf: empresa.uf,
    situacao_codigo: empresa.situacaoCodigo,
    situacao: empresa.situacao,
    celular: empresa.celular ?? null,
    atualizado_em: new Date().toISOString(),
  }));
  if (linhas.length === 0) {
    throw new Error('Não há empresas válidas para salvar na lista.');
  }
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
  if (erroVinculos) {
    throw new Error(erroVinculos.message);
  }
  return {
    listaId: lista.id as string,
    nome: lista.nome as string,
    quantidade: vinculos.length,
  };
}
