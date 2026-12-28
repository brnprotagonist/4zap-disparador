import { diaEmBrasilia } from '../protecoes/relatorio-diario';
import { categoriaDoCusto } from './custo';
import type { CampanhaGuardada, StatusCampanha, StatusEnvio } from './tipos';

// O PostgREST do Supabase devolve no máximo 1.000 linhas por consulta,
// então as leituras paginam com `.range()` até a última página.
export const TAMANHO_PAGINA = 1000;

export interface Pagina<T> {
  data: T[] | null;
  error: { message: string } | null;
}

export async function lerTodasAsPaginas<T>(
  descricao: string,
  pagina: (de: number, ate: number) => PromiseLike<Pagina<T>>,
): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += TAMANHO_PAGINA) {
    const { data, error } = await pagina(de, de + TAMANHO_PAGINA - 1);
    if (error) throw new Error(`Falha ao ler ${descricao}: ${error.message}`);
    const linhas = data ?? [];
    todas.push(...linhas);
    if (linhas.length < TAMANHO_PAGINA) return todas;
  }
}

export interface LinhaCampanhaDaConta {
  id: string;
  nome: string;
  lista_id: string;
  modelo_id: string;
  quantidade: number;
  dias: number;
  empresas_por_dia: number;
  baloes: number[] | null;
  status: string;
  aviso_pausa: string | null;
  criado_em: string;
}

export interface LinhaModeloDaConta {
  id: string;
  nome: string;
  categoria: string;
  categoria_aprovada: string | null;
}

export interface LinhaListaDaConta {
  id: string;
  nome: string;
}

export interface EnvioParaAgregar {
  id: string;
  campanha_id: string;
  status: StatusEnvio;
  agendado_para: string;
}

export interface RespostaParaAgregar {
  envio_id: string | null;
}

export interface AgregadoDeCampanha {
  enviosPorStatus: Partial<Record<StatusEnvio, number>>;
  enviadas: number;
  entregues: number;
  lidas: number;
  respostas: number;
  falhas: number;
  naFila: number;
  incertos: number;
  primeiroDia: string | null;
  ultimoDia: string | null;
}

const STATUS_ENVIADAS: ReadonlySet<StatusEnvio> = new Set([
  'enviada',
  'entregue',
  'lida',
  'respondida',
]);
const STATUS_ENTREGUES: ReadonlySet<StatusEnvio> = new Set(['entregue', 'lida', 'respondida']);
const STATUS_LIDAS: ReadonlySet<StatusEnvio> = new Set(['lida', 'respondida']);

function agregadoVazio(): AgregadoDeCampanha {
  return {
    enviosPorStatus: {},
    enviadas: 0,
    entregues: 0,
    lidas: 0,
    respostas: 0,
    falhas: 0,
    naFila: 0,
    incertos: 0,
    primeiroDia: null,
    ultimoDia: null,
  };
}

function adicionarEnvioRespondido(
  porCampanha: Map<string, Set<string>>,
  campanhaId: string,
  envioId: string,
): void {
  let respondidos = porCampanha.get(campanhaId);
  if (!respondidos) {
    respondidos = new Set();
    porCampanha.set(campanhaId, respondidos);
  }
  respondidos.add(envioId);
}

export function agregarEnviosPorCampanha(
  envios: readonly EnvioParaAgregar[],
  respostas: readonly RespostaParaAgregar[],
): Map<string, AgregadoDeCampanha> {
  const porCampanha = new Map<string, AgregadoDeCampanha>();
  const respondeuPorCampanha = new Map<string, Set<string>>();
  const campanhaDoEnvio = new Map<string, string>();

  for (const envio of envios) {
    let agregado = porCampanha.get(envio.campanha_id);
    if (!agregado) {
      agregado = agregadoVazio();
      porCampanha.set(envio.campanha_id, agregado);
    }
    agregado.enviosPorStatus[envio.status] = (agregado.enviosPorStatus[envio.status] ?? 0) + 1;
    if (STATUS_ENVIADAS.has(envio.status)) agregado.enviadas += 1;
    if (STATUS_ENTREGUES.has(envio.status)) agregado.entregues += 1;
    if (STATUS_LIDAS.has(envio.status)) agregado.lidas += 1;
    if (envio.status === 'falhou') agregado.falhas += 1;
    if (envio.status === 'na_fila') agregado.naFila += 1;
    if (envio.status === 'incerto') agregado.incertos += 1;

    const dia = diaEmBrasilia(envio.agendado_para);
    if (dia !== null) {
      if (agregado.primeiroDia === null || dia < agregado.primeiroDia) {
        agregado.primeiroDia = dia;
      }
      if (agregado.ultimoDia === null || dia > agregado.ultimoDia) {
        agregado.ultimoDia = dia;
      }
    }

    campanhaDoEnvio.set(envio.id, envio.campanha_id);
    if (envio.status === 'respondida') {
      adicionarEnvioRespondido(respondeuPorCampanha, envio.campanha_id, envio.id);
    }
  }

  for (const resposta of respostas) {
    if (resposta.envio_id === null) continue;
    const campanhaId = campanhaDoEnvio.get(resposta.envio_id);
    if (campanhaId === undefined) continue;
    adicionarEnvioRespondido(respondeuPorCampanha, campanhaId, resposta.envio_id);
  }

  for (const [campanhaId, respondidos] of respondeuPorCampanha) {
    const agregado = porCampanha.get(campanhaId);
    if (agregado) agregado.respostas = respondidos.size;
  }

  return porCampanha;
}

export function montarCampanhasDaConta(entrada: {
  campanhas: readonly LinhaCampanhaDaConta[];
  modelos: readonly LinhaModeloDaConta[];
  listas: readonly LinhaListaDaConta[];
  envios: readonly EnvioParaAgregar[];
  respostas: readonly RespostaParaAgregar[];
}): CampanhaGuardada[] {
  const agregados = agregarEnviosPorCampanha(entrada.envios, entrada.respostas);
  const modeloPorId = new Map(entrada.modelos.map((modelo) => [modelo.id, modelo]));
  const listaPorId = new Map(entrada.listas.map((lista) => [lista.id, lista.nome]));

  return entrada.campanhas.map((linha) => {
    const modelo = modeloPorId.get(linha.modelo_id);
    const agregado = agregados.get(linha.id) ?? agregadoVazio();
    const nomeModelo = modelo?.nome ?? '(modelo removido)';
    return {
      id: linha.id,
      nome: linha.nome,
      listaId: linha.lista_id,
      modeloId: linha.modelo_id,
      nomeModelo,
      mensagem: nomeModelo,
      lista: listaPorId.get(linha.lista_id) ?? '(lista removida)',
      categoria: modelo
        ? categoriaDoCusto({
            categoria: modelo.categoria,
            categoriaAprovada: modelo.categoria_aprovada,
          })
        : 'marketing',
      quantidade: linha.quantidade,
      dias: linha.dias,
      empresasPorDia: linha.empresas_por_dia,
      baloes: linha.baloes ?? [1],
      status: linha.status as StatusCampanha,
      avisoPausa: linha.aviso_pausa ?? null,
      criadoEm: linha.criado_em,
      enviosPorStatus: agregado.enviosPorStatus,
      enviadas: agregado.enviadas,
      entregues: agregado.entregues,
      lidas: agregado.lidas,
      respostas: agregado.respostas,
      falhas: agregado.falhas,
      naFila: agregado.naFila,
      incertos: agregado.incertos,
      primeiroDia: agregado.primeiroDia,
      ultimoDia: agregado.ultimoDia,
    };
  });
}
