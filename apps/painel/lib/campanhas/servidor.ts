import 'server-only';

import { lerModoCanal, type CanalWhatsApp } from '@4zap/whatsapp';
import { createAdminClient } from '@/lib/supabase/server-admin';
import {
  aplicarListaLimpa,
  celularValido,
  type EmpresaParaListaLimpa,
} from '@/lib/listas/lista-limpa';
import {
  listarListasDaConta,
  obterTelefonesNaoAceitouContato,
  obterTelefonesRecentes90Dias,
} from '@/lib/listas/servidor';
import { obterCanalEModo } from '@/lib/modelos/canal-servidor';
import { hojeEmBrasilia, lerEstadoAquecimento } from '../aquecimento/servidor';
import { exigirTrajetoria, resumirAquecimento } from '../aquecimento/trajetoria';
import { LIMITE_META_24H } from '../protecoes/limite-24h';
import { avaliarUsoKapsoMes, janelaMesAtual } from '../protecoes/uso-kapso';
import {
  lerTodasAsPaginas,
  montarCampanhasDaConta,
  type EnvioParaAgregar,
  type LinhaCampanhaDaConta,
  type LinhaListaDaConta,
  type RespostaParaAgregar,
} from './agregacao';
import { LIMITE_KAPSO_MES, categoriaDoCusto } from './custo';
import { reagendarPendentesDaCampanha } from './retomada';
import { agendarEnvios, inicioDaCampanha } from './ritmo';
import {
  baloesAprovadosDoModelo,
  baloesSemModeloAprovado,
  modeloPodeDisparar,
  type CampanhaValidada,
} from './validacao';
import type {
  CampanhaGuardada,
  EnvioGuardado,
  OpcaoLista,
  OpcaoModelo,
  StatusCampanha,
  StatusEnvio,
  UsoKapsoMes,
} from './tipos';

// Código de servidor da aba Campanhas: resolve a Conta na rota e grava
// sempre filtrando por conta_id (o cliente administrativo ignora o RLS).

interface LinhaModeloCampanha {
  id: string;
  nome: string;
  categoria: string;
  categoria_aprovada: string | null;
  status: string;
  simulado: boolean;
  balao_2: string | null;
  balao_3: string | null;
}

interface LinhaEmpresaCampanha {
  id: string;
  cnpj: string;
  razao_social: string;
  celular: string | null;
  situacao_codigo: string;
  situacao: string;
  eh_mei: boolean | null;
}

function categoriaEfetiva(modelo: LinhaModeloCampanha): 'marketing' | 'utilidade' {
  return categoriaDoCusto({
    categoria: modelo.categoria,
    categoriaAprovada: modelo.categoria_aprovada,
  });
}

/** Listas e modelos da Conta para o formulário de campanha. */
export async function listarOpcoesDaCampanha(contaId: string): Promise<{
  listas: OpcaoLista[];
  modelos: OpcaoModelo[];
}> {
  const [listas, modelosBanco] = await Promise.all([
    listarListasDaConta(contaId),
    listarModelosDaConta(contaId),
  ]);
  return {
    listas: listas.map((lista) => ({
      id: lista.id,
      nome: lista.nome,
      quantidadeEmpresas: lista.quantidadeEmpresas,
    })),
    modelos: modelosBanco.map((modelo) => ({
      id: modelo.id,
      nome: modelo.nome,
      categoria: categoriaEfetiva(modelo),
      categoriaAprovada: modelo.categoria_aprovada,
      status: modelo.status,
      simulado: modelo.simulado,
      baloesAprovados: baloesAprovadosDoModelo({
        balao2: modelo.balao_2,
        balao3: modelo.balao_3,
      }),
      temBalao2: modelo.balao_2 !== null,
      temBalao3: modelo.balao_3 !== null,
    })),
  };
}

async function listarModelosDaConta(contaId: string): Promise<LinhaModeloCampanha[]> {
  const supabase = createAdminClient();
  return lerTodasAsPaginas<LinhaModeloCampanha>('os modelos', (de, ate) =>
    supabase
      .from('modelos')
      .select('id,nome,categoria,categoria_aprovada,status,simulado,balao_2,balao_3')
      .eq('conta_id', contaId)
      .order('criado_em', { ascending: false })
      .order('id')
      .range(de, ate),
  );
}

async function obterModeloDaConta(contaId: string, modeloId: string): Promise<LinhaModeloCampanha> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('modelos')
    .select('id,nome,categoria,categoria_aprovada,status,simulado,balao_2,balao_3')
    .eq('conta_id', contaId)
    .eq('id', modeloId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Modelo não encontrado nesta conta.');
  return data as unknown as LinhaModeloCampanha;
}

async function obterEmpresasDaListaCampanha(
  contaId: string,
  listaId: string,
): Promise<LinhaEmpresaCampanha[]> {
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
    .select('id,cnpj,razao_social,celular,situacao_codigo,situacao,eh_mei')
    .eq('conta_id', contaId)
    .in('id', ids);
  if (error || !empresas) {
    throw new Error(error?.message ?? 'Não foi possível ler as empresas da lista.');
  }
  return empresas as unknown as LinhaEmpresaCampanha[];
}

/**
 * Uso da Kapso no mês (lido do canal), para mostrar antes de confirmar.
 * No Modo sandbox não há canal: devolve zeros marcados como simulados.
 */
export async function lerUsoKapsoMes(canal: CanalWhatsApp | null): Promise<UsoKapsoMes> {
  if (!canal) {
    return { mensagensFaturaveis: 0, limite: LIMITE_KAPSO_MES, simulado: true };
  }
  const uso = await canal.lerUsoMes(janelaMesAtual());
  return {
    mensagensFaturaveis: uso.mensagensFaturaveis,
    limite: LIMITE_KAPSO_MES,
    simulado: false,
  };
}

/**
 * Em produção, a confirmação para quando o mês da Kapso chegou a 100%.
 * Sem conseguir ler o uso, também não confirma: passar do plano grátis
 * gera cobrança.
 */
async function garantirUsoKapsoDisponivel(): Promise<void> {
  const { canal, modo } = obterCanalEModo();
  if (modo === 'sandbox' || !canal) return;
  let uso: UsoKapsoMes;
  try {
    uso = await lerUsoKapsoMes(canal);
  } catch {
    throw new Error(
      'Não foi possível ler o uso da Kapso no mês; a campanha não foi confirmada. Tente de novo.',
    );
  }
  const avaliacao = avaliarUsoKapsoMes(uso);
  if (!avaliacao.podeConfirmar) throw new Error(avaliacao.mensagem);
}

export interface ResultadoCriacaoCampanha {
  id: string;
  nome: string;
  quantidade: number;
  categoria: 'marketing' | 'utilidade';
  baloes: number[];
}

/**
 * Cria a campanha e a fila inteira: a lista passa pela lista limpa
 * (proteções de sempre, incluindo os 90 dias), as empresas saem na
 * ordem da lista até a quantidade pedida, e cada envio ganha horário
 * pelo Ritmo e uma chave de idempotência única.
 */
export async function criarCampanha(
  contaId: string,
  entrada: CampanhaValidada,
  agora: Date = new Date(),
): Promise<ResultadoCriacaoCampanha> {
  const modelo = await obterModeloDaConta(contaId, entrada.modeloId);
  if (!modeloPodeDisparar(modelo, lerModoCanal(process.env.KAPSO_MODO))) {
    throw new Error(
      `O modelo "${modelo.nome}" ainda não foi aprovado pela Meta (status: ${modelo.status}). ` +
        'A campanha só pode usar modelo aprovado.',
    );
  }
  const supabase = createAdminClient();
  exigirTrajetoria(await lerEstadoAquecimento(supabase, contaId));
  await garantirUsoKapsoDisponivel();
  const aprovados = baloesAprovadosDoModelo({ balao2: modelo.balao_2, balao3: modelo.balao_3 });
  const semModelo = baloesSemModeloAprovado(entrada.baloes, aprovados);
  if (semModelo.length > 0) {
    throw new Error(
      `Os balões ${semModelo.join(', ')} ainda não têm modelo aprovado próprio: ` +
        'só o 1º balão pode sair nesta campanha.',
    );
  }

  const nome = entrada.nome.trim() || `Campanha — ${modelo.nome}`;

  const [linhas, naoAceitou, recentes] = await Promise.all([
    obterEmpresasDaListaCampanha(contaId, entrada.listaId),
    obterTelefonesNaoAceitouContato(contaId),
    obterTelefonesRecentes90Dias(contaId),
  ]);

  const paraLimpa: EmpresaParaListaLimpa[] = linhas.map((linha) => ({
    cnpj: linha.cnpj,
    razaoSocial: linha.razao_social,
    celular: linha.celular,
    situacaoCodigo: linha.situacao_codigo,
    situacao: linha.situacao,
    ehMei: linha.eh_mei,
  }));
  const limpa = aplicarListaLimpa(paraLimpa, {
    telefonesRecentes90Dias: recentes,
    naoAceitouContato: naoAceitou,
  });
  const porCnpj = new Map(linhas.map((linha) => [linha.cnpj, linha]));
  const selecionadas = limpa.limpas
    .slice(0, entrada.quantidade)
    .map((empresa) => porCnpj.get(empresa.cnpj))
    .filter((linha): linha is LinhaEmpresaCampanha => linha !== undefined);
  if (selecionadas.length === 0) {
    throw new Error(
      'A lista limpa está vazia para esta lista: nenhuma empresa pode receber a campanha agora.',
    );
  }

  const agendados = agendarEnvios({
    quantidade: selecionadas.length,
    empresasPorDia: entrada.empresasPorDia,
    inicio: inicioDaCampanha(entrada.inicioEm, agora),
  });

  const { data: campanha, error: erroCampanha } = await supabase
    .from('campanhas')
    .insert({
      conta_id: contaId,
      nome,
      lista_id: entrada.listaId,
      modelo_id: entrada.modeloId,
      quantidade: selecionadas.length,
      dias: entrada.dias,
      empresas_por_dia: entrada.empresasPorDia,
      baloes: entrada.baloes,
      status: 'ativa',
    })
    .select('id')
    .single();
  if (erroCampanha || !campanha) {
    throw new Error(erroCampanha?.message ?? 'Não foi possível criar a campanha.');
  }
  const campanhaId = campanha.id as string;

  const envios = selecionadas.map((empresa, indice) => {
    const telefone =
      celularValido({
        cnpj: empresa.cnpj,
        razaoSocial: empresa.razao_social,
        celular: empresa.celular,
      }) ?? '';
    return {
      conta_id: contaId,
      campanha_id: campanhaId,
      empresa_id: empresa.id,
      telefone_e164: telefone,
      razao_social: empresa.razao_social,
      agendado_para: (agendados[indice] as Date).toISOString(),
      status: 'na_fila',
      chave_idempotencia: `${campanhaId}:${empresa.id}`,
    };
  });
  const { error: erroEnvios } = await supabase.from('envios').insert(envios);
  if (erroEnvios) throw new Error(erroEnvios.message);

  return {
    id: campanhaId,
    nome,
    quantidade: selecionadas.length,
    categoria: categoriaEfetiva(modelo),
    baloes: entrada.baloes,
  };
}

/** Campanhas da Conta com os números agregados de envios e respostas. */
export async function listarCampanhasDaConta(contaId: string): Promise<CampanhaGuardada[]> {
  const supabase = createAdminClient();
  const [campanhas, envios, respostas, modelos, listas] = await Promise.all([
    lerTodasAsPaginas<LinhaCampanhaDaConta>('as campanhas', (de, ate) =>
      supabase
        .from('campanhas')
        .select(
          'id,nome,lista_id,modelo_id,quantidade,dias,empresas_por_dia,baloes,status,aviso_pausa,criado_em',
        )
        .eq('conta_id', contaId)
        .order('criado_em', { ascending: false })
        .order('id')
        .range(de, ate),
    ),
    lerTodasAsPaginas<EnvioParaAgregar>('os envios', (de, ate) =>
      supabase
        .from('envios')
        .select('id,campanha_id,status,agendado_para')
        .eq('conta_id', contaId)
        .order('id')
        .range(de, ate),
    ),
    lerTodasAsPaginas<RespostaParaAgregar>('as respostas', (de, ate) =>
      supabase
        .from('respostas')
        .select('envio_id')
        .eq('conta_id', contaId)
        .order('id')
        .range(de, ate),
    ),
    listarModelosDaConta(contaId),
    lerTodasAsPaginas<LinhaListaDaConta>('as listas', (de, ate) =>
      supabase.from('listas').select('id,nome').eq('conta_id', contaId).order('id').range(de, ate),
    ),
  ]);
  return montarCampanhasDaConta({ campanhas, modelos, listas, envios, respostas });
}

/**
 * Teto de empresas por dia em vigor para a Conta agora: o limite do
 * aquecimento quando há trajetória (inclusive 0 nas etapas iniciais e
 * quando parado) e o limite da Meta (250) quando ainda não há.
 */
export async function lerLimitePorDiaDaConta(
  contaId: string,
  agora: Date = new Date(),
): Promise<number> {
  const supabase = createAdminClient();
  const estado = await lerEstadoAquecimento(supabase, contaId);
  if (!estado) return LIMITE_META_24H;
  const resumo = resumirAquecimento(estado, hojeEmBrasilia(agora));
  return Math.min(LIMITE_META_24H, resumo.limiteDiario);
}

/** Envios de uma campanha da Conta, em ordem de agendamento. */
export async function listarEnviosDaCampanha(
  contaId: string,
  campanhaId: string,
): Promise<EnvioGuardado[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('envios')
    .select('id,telefone_e164,razao_social,agendado_para,status,tentativas,ultimo_erro,enviado_em')
    .eq('conta_id', contaId)
    .eq('campanha_id', campanhaId)
    .order('agendado_para', { ascending: true })
    .limit(250);
  if (error || !data) {
    throw new Error(error?.message ?? 'Não foi possível listar os envios da campanha.');
  }
  return data.map((linha) => ({
    id: linha.id as string,
    telefoneE164: linha.telefone_e164 as string,
    razaoSocial: linha.razao_social as string,
    agendadoPara: linha.agendado_para as string,
    status: linha.status as StatusEnvio,
    tentativas: linha.tentativas as number,
    ultimoErro: (linha.ultimo_erro as string | null) ?? null,
    enviadoEm: (linha.enviado_em as string | null) ?? null,
  }));
}

export type AcaoCampanha = 'pausar' | 'retomar' | 'cancelar';

/**
 * Pausa, retoma ou cancela a campanha. Retomar reagenda os envios na
 * fila pelo Ritmo antes de reativar. Cancelar também cancela os
 * envios que ainda estão na fila; os já enviados ficam como estão.
 * A campanha parada por qualidade vermelha também é retomada aqui: a
 * qualidade é lida de novo no começo da rodada seguinte da fila.
 */
export async function mudarStatusCampanha(
  contaId: string,
  campanhaId: string,
  acao: AcaoCampanha,
  agora: Date = new Date(),
): Promise<StatusCampanha> {
  const supabase = createAdminClient();
  const { data: atual, error: erroAtual } = await supabase
    .from('campanhas')
    .select('status,empresas_por_dia')
    .eq('conta_id', contaId)
    .eq('id', campanhaId)
    .maybeSingle();
  if (erroAtual) throw new Error(erroAtual.message);
  if (!atual) throw new Error('Campanha não encontrada nesta conta.');
  const statusAtual = atual.status as StatusCampanha;

  let novo: StatusCampanha;
  if (acao === 'pausar') {
    if (statusAtual !== 'ativa') throw new Error('Só uma campanha ativa pode ser pausada.');
    novo = 'pausada';
  } else if (acao === 'retomar') {
    if (statusAtual !== 'pausada' && statusAtual !== 'parada') {
      throw new Error('Só uma campanha pausada ou parada pode ser retomada.');
    }
    await reagendarPendentesDaCampanha(supabase, {
      contaId,
      campanhaId,
      empresasPorDia: atual.empresas_por_dia as number,
      agora,
    });
    novo = 'ativa';
  } else {
    if (statusAtual === 'cancelada') throw new Error('Esta campanha já está cancelada.');
    novo = 'cancelada';
  }

  const { error: erroUpdate } = await supabase
    .from('campanhas')
    .update({ status: novo, atualizado_em: agora.toISOString() })
    .eq('conta_id', contaId)
    .eq('id', campanhaId);
  if (erroUpdate) throw new Error(erroUpdate.message);

  if (acao === 'cancelar') {
    const { error: erroEnvios } = await supabase
      .from('envios')
      .update({ status: 'cancelada', atualizado_em: new Date().toISOString() })
      .eq('conta_id', contaId)
      .eq('campanha_id', campanhaId)
      .eq('status', 'na_fila');
    if (erroEnvios) throw new Error(erroEnvios.message);
  }
  return novo;
}
