import type { EmpresaDoCsv } from '../listas/csv';

export type CampoEmpresaOpcional =
  | 'nomeFantasia'
  | 'atividadeCodigo'
  | 'atividadeDescricao'
  | 'cidade'
  | 'uf'
  | 'situacaoCodigo'
  | 'situacao'
  | 'celular';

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
  /** Campos que a origem não trouxe; na gravação, a Empresa existente mantém o valor guardado. */
  camposNaoInformados?: ReadonlyArray<CampoEmpresaOpcional>;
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
    const atividadeCodigo = texto('atividadeCodigo');
    const atividadeDescricao = texto('atividadeDescricao');
    const cidade = texto('cidade');
    const uf = texto('uf');
    const situacaoCodigo = texto('situacaoCodigo');
    const situacao = texto('situacao');
    const naoInformados: CampoEmpresaOpcional[] = [];
    if (nomeFantasia.length === 0) naoInformados.push('nomeFantasia');
    if (atividadeCodigo.length === 0) naoInformados.push('atividadeCodigo');
    if (atividadeDescricao.length === 0) naoInformados.push('atividadeDescricao');
    if (cidade.length === 0) naoInformados.push('cidade');
    if (uf.length === 0) naoInformados.push('uf');
    if (situacaoCodigo.length === 0 && situacao.length === 0) {
      naoInformados.push('situacaoCodigo', 'situacao');
    }
    if (celular.length === 0) naoInformados.push('celular');
    validas.push({
      cnpj,
      razaoSocial: texto('razaoSocial'),
      ...(nomeFantasia.length > 0 ? { nomeFantasia } : {}),
      atividadeCodigo,
      atividadeDescricao,
      cidade,
      uf,
      situacaoCodigo,
      situacao,
      ...(celular.length > 0 ? { celular } : {}),
      ehMei: typeof registro.ehMei === 'boolean' ? registro.ehMei : null,
      ...(naoInformados.length > 0 ? { camposNaoInformados: naoInformados } : {}),
    });
  }
  return validas;
}

/**
 * Empresa importada por planilha no formato da Busca. A planilha não traz
 * atividade; cidade, UF, fantasia e situação só são informados quando a
 * coluna existe e tem valor. A situação padrão (ativa) fica para a empresa
 * nova no momento da gravação.
 */
export function linhaDoCsvParaSalvar(empresa: EmpresaDoCsv): LinhaEmpresaParaSalvar {
  const naoInformados: CampoEmpresaOpcional[] = ['atividadeCodigo', 'atividadeDescricao'];
  if (empresa.nomeFantasia === undefined) naoInformados.push('nomeFantasia');
  if (empresa.cidade.length === 0) naoInformados.push('cidade');
  if (empresa.uf.length === 0) naoInformados.push('uf');
  if (!empresa.situacaoInformada) naoInformados.push('situacaoCodigo', 'situacao');
  return {
    cnpj: empresa.cnpj,
    razaoSocial: empresa.razaoSocial,
    ...(empresa.nomeFantasia !== undefined ? { nomeFantasia: empresa.nomeFantasia } : {}),
    atividadeCodigo: '',
    atividadeDescricao: '',
    cidade: empresa.cidade,
    uf: empresa.uf,
    situacaoCodigo: empresa.situacaoCodigo,
    situacao: empresa.situacao,
    celular: empresa.celular,
    ehMei: empresa.ehMei,
    camposNaoInformados: naoInformados,
  };
}

export interface LinhaEmpresaParaGravar {
  conta_id: string;
  cnpj: string;
  razao_social: string;
  nome_fantasia?: string;
  atividade_codigo?: string;
  atividade_descricao?: string;
  cidade?: string;
  uf?: string;
  situacao_codigo?: string;
  situacao?: string;
  celular?: string;
  eh_mei: boolean | null;
  atualizado_em: string;
}

/**
 * Linhas da tabela `empresas` para o upsert, sempre com conta_id.
 * Campo opcional ausente significa "a origem não informou": na gravação,
 * uma Empresa que já existe na Conta mantém o valor guardado nesse campo.
 */
export function linhasDeEmpresasParaGravar(
  contaId: string,
  empresas: ReadonlyArray<LinhaEmpresaParaSalvar>,
  agora: Date,
): LinhaEmpresaParaGravar[] {
  return empresas.map((empresa) => {
    const naoInformado = (campo: CampoEmpresaOpcional): boolean =>
      empresa.camposNaoInformados?.includes(campo) === true;
    return {
      conta_id: contaId,
      cnpj: empresa.cnpj,
      razao_social: empresa.razaoSocial,
      ...(empresa.nomeFantasia !== undefined && !naoInformado('nomeFantasia')
        ? { nome_fantasia: empresa.nomeFantasia }
        : {}),
      ...(!naoInformado('atividadeCodigo') ? { atividade_codigo: empresa.atividadeCodigo } : {}),
      ...(!naoInformado('atividadeDescricao')
        ? { atividade_descricao: empresa.atividadeDescricao }
        : {}),
      ...(!naoInformado('cidade') ? { cidade: empresa.cidade } : {}),
      ...(!naoInformado('uf') ? { uf: empresa.uf } : {}),
      ...(!naoInformado('situacaoCodigo') ? { situacao_codigo: empresa.situacaoCodigo } : {}),
      ...(!naoInformado('situacao') ? { situacao: empresa.situacao } : {}),
      ...(empresa.celular !== undefined && !naoInformado('celular')
        ? { celular: empresa.celular }
        : {}),
      eh_mei: empresa.ehMei,
      atualizado_em: agora.toISOString(),
    };
  });
}

export interface LinhaEmpresaGravavel {
  conta_id: string;
  cnpj: string;
  razao_social: string;
  nome_fantasia: string | null;
  atividade_codigo: string;
  atividade_descricao: string;
  cidade: string;
  uf: string;
  situacao_codigo: string;
  situacao: string;
  celular: string | null;
  eh_mei: boolean | null;
  atualizado_em: string;
}

interface LinhaEmpresaExistente {
  cnpj: string;
  nome_fantasia: string | null;
  atividade_codigo: string;
  atividade_descricao: string;
  cidade: string;
  uf: string;
  situacao_codigo: string;
  situacao: string;
  celular: string | null;
  eh_mei: boolean | null;
}

interface RespostaLeituraEmpresas {
  data: ReadonlyArray<LinhaEmpresaExistente> | null;
  error: { message: string } | null;
}

interface RespostaUpsertEmpresas {
  data: { id: unknown }[] | null;
  error: { message: string } | null;
}

export interface ClienteUpsertEmpresas {
  from(tabela: 'empresas'): {
    select(colunas: string): {
      eq(
        coluna: string,
        valor: string,
      ): {
        in(
          coluna: string,
          valores: readonly string[],
        ): {
          order(
            coluna: string,
            opcoes: { ascending: boolean },
          ): {
            range(de: number, ate: number): PromiseLike<RespostaLeituraEmpresas>;
          };
        };
      };
    };
    upsert(
      linhas: object[],
      opcoes: { onConflict: string },
    ): { select(colunas: 'id'): PromiseLike<RespostaUpsertEmpresas> };
  };
}

const TAMANHO_PAGINA = 1000;
const TAMANHO_BLOCO_CNPJS = 200;
const CAMPOS_EXISTENTES =
  'cnpj,nome_fantasia,atividade_codigo,atividade_descricao,cidade,uf,situacao_codigo,situacao,celular,eh_mei';

async function lerEmpresasExistentes(
  cliente: ClienteUpsertEmpresas,
  contaId: string,
  cnpjs: readonly string[],
): Promise<Map<string, LinhaEmpresaExistente>> {
  const encontradas = new Map<string, LinhaEmpresaExistente>();
  const unicos = [...new Set(cnpjs)];
  for (let inicio = 0; inicio < unicos.length; inicio += TAMANHO_BLOCO_CNPJS) {
    const bloco = unicos.slice(inicio, inicio + TAMANHO_BLOCO_CNPJS);
    for (let de = 0; ;) {
      const { data, error } = await cliente
        .from('empresas')
        .select(CAMPOS_EXISTENTES)
        .eq('conta_id', contaId)
        .in('cnpj', bloco)
        .order('cnpj', { ascending: true })
        .range(de, de + TAMANHO_PAGINA - 1);
      if (error) throw new Error(error.message);
      const pagina = data ?? [];
      for (const linha of pagina) encontradas.set(linha.cnpj, linha);
      if (pagina.length < TAMANHO_PAGINA) break;
      de += pagina.length;
    }
  }
  return encontradas;
}

function mesclarLinha(
  linha: LinhaEmpresaParaGravar,
  existente: LinhaEmpresaExistente | undefined,
): LinhaEmpresaGravavel {
  return {
    conta_id: linha.conta_id,
    cnpj: linha.cnpj,
    razao_social: linha.razao_social,
    nome_fantasia: linha.nome_fantasia ?? existente?.nome_fantasia ?? null,
    atividade_codigo: linha.atividade_codigo ?? existente?.atividade_codigo ?? '',
    atividade_descricao: linha.atividade_descricao ?? existente?.atividade_descricao ?? '',
    cidade: linha.cidade ?? existente?.cidade ?? '',
    uf: linha.uf ?? existente?.uf ?? '',
    situacao_codigo: linha.situacao_codigo ?? existente?.situacao_codigo ?? 'ACTIVE',
    situacao: linha.situacao ?? existente?.situacao ?? 'ativa',
    celular: linha.celular ?? existente?.celular ?? null,
    eh_mei: linha.eh_mei ?? existente?.eh_mei ?? null,
    atualizado_em: linha.atualizado_em,
  };
}

/**
 * Grava as empresas por Conta+CNPJ e devolve os ids gravados.
 * Antes do upsert, lê as Empresas que já existem na Conta para preservar
 * todo campo que a origem não informou (inclusive a situação e o MEI já
 * conhecido quando `eh_mei` vem null). Empresa nova recebe os padrões.
 */
export async function gravarEmpresas(
  cliente: ClienteUpsertEmpresas,
  linhas: ReadonlyArray<LinhaEmpresaParaGravar>,
): Promise<string[]> {
  if (linhas.length === 0) return [];
  const contaId = linhas[0]?.conta_id ?? '';
  const existentes = await lerEmpresasExistentes(
    cliente,
    contaId,
    linhas.map((linha) => linha.cnpj),
  );
  const completas = linhas.map((linha) => mesclarLinha(linha, existentes.get(linha.cnpj)));
  const { data, error } = await cliente
    .from('empresas')
    .upsert(completas, { onConflict: 'conta_id,cnpj' })
    .select('id');
  if (error || !data) {
    throw new Error(error?.message ?? 'Não foi possível salvar as empresas.');
  }
  return data.map((linha) => linha.id as string);
}
