import type { EmpresaDoCsv } from '../listas/csv';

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
  ehMei: boolean | null;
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
      ehMei: typeof registro.ehMei === 'boolean' ? registro.ehMei : null,
    });
  }
  return validas;
}

/** Empresa importada por planilha no formato da Busca; a planilha não traz atividade. */
export function linhaDoCsvParaSalvar(empresa: EmpresaDoCsv): LinhaEmpresaParaSalvar {
  return { ...empresa, atividadeCodigo: '', atividadeDescricao: '' };
}

/**
 * Linhas da tabela `empresas` para o upsert, sempre com conta_id.
 * `eh_mei` null = MEI não checado: exige a coluna sem `not null`.
 */
export function linhasDeEmpresasParaGravar(
  contaId: string,
  empresas: ReadonlyArray<LinhaEmpresaParaSalvar>,
  agora: Date,
) {
  return empresas.map((empresa) => ({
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
    eh_mei: empresa.ehMei,
    atualizado_em: agora.toISOString(),
  }));
}

export type LinhaEmpresaGravavel = ReturnType<typeof linhasDeEmpresasParaGravar>[number];

interface RespostaUpsertEmpresas {
  data: { id: unknown }[] | null;
  error: { message: string } | null;
}

export interface ClienteUpsertEmpresas {
  from(tabela: 'empresas'): {
    upsert(
      linhas: object[],
      opcoes: { onConflict: string },
    ): { select(colunas: 'id'): PromiseLike<RespostaUpsertEmpresas> };
  };
}

/**
 * Grava as empresas por Conta+CNPJ e devolve os ids gravados.
 * `eh_mei` null (não checado) nunca apaga um MEI já conhecido: essas linhas
 * vão sem a coluna, num upsert separado, porque o PostgREST usa a união das
 * chaves do lote e grava null onde uma linha não traz a chave.
 */
export async function gravarEmpresas(
  cliente: ClienteUpsertEmpresas,
  linhas: ReadonlyArray<LinhaEmpresaGravavel>,
): Promise<string[]> {
  const comSinal = linhas.filter((linha) => linha.eh_mei !== null);
  const semSinal = linhas
    .filter((linha) => linha.eh_mei === null)
    .map(({ eh_mei, ...semMei }) => {
      void eh_mei;
      return semMei;
    });
  const ids: string[] = [];
  for (const lote of [comSinal, semSinal]) {
    if (lote.length === 0) continue;
    const { data, error } = await cliente
      .from('empresas')
      .upsert(lote, { onConflict: 'conta_id,cnpj' })
      .select('id');
    if (error || !data) {
      throw new Error(error?.message ?? 'Não foi possível salvar as empresas.');
    }
    ids.push(...data.map((linha) => linha.id as string));
  }
  return ids;
}
