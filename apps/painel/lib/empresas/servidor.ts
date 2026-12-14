import 'server-only';

import {
  ClienteCnpja,
  ClienteIaFiltros,
  configuracaoCnpjaDeAmbiente,
  configuracaoIaDeAmbiente,
  type EmpresaEncontrada,
} from '@4zap/empresas';
import { createAdminClient } from '@/lib/supabase/server-admin';
import { linhasDeEmpresasParaGravar } from './linhas';

export { validarEmpresasParaSalvar, type LinhaEmpresaParaSalvar } from './linhas';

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
  const linhas = linhasDeEmpresasParaGravar(contaId, empresas, new Date());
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
