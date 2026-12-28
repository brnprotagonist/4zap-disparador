// Dados fictícios da skill verify-painel.
//
// montarSeed(contaId, now) é uma função pura: mesmos (contaId, now) devolvem
// exatamente as mesmas linhas, todas com conta_id = contaId. O orquestrador
// insere essas linhas pela REST (service_role) e apaga tudo pelo conta_id.
//
// PERIGO: o pg_cron do projeto 4zap chama a fila de produção todo minuto.
// Nenhuma Campanha deste seed nasce 'ativa': as duas já entram com o status
// final ('concluida' e 'pausada') ANTES de qualquer Envio. O claim só olha
// Campanha 'ativa' (supabase/migrations/0005_campanhas_fila.sql:280 e :314;
// supabase/migrations/0011_claim_limite_por_campanha.sql:75 e :136;
// supabase/migrations/0013_claim_modelo_aprovado.sql:64 e :129), então o
// Envio 'na_fila' da Campanha pausada nunca é reivindicado, nem por um
// instante.
import { createHash } from 'node:crypto';

// Ordem de inserção respeita as chaves estrangeiras: Campanhas antes dos
// Envios (e já com o status final), Respostas depois de Envios/Campanhas/
// Empresas, vínculos de Lista depois de Listas e Empresas.
export const TABELAS_SEED = Object.freeze([
  'empresas',
  'listas',
  'lista_empresas',
  'modelos',
  'campanhas',
  'envios',
  'respostas',
  'nao_aceitou_contato',
]);

// Ordem de exclusão: filhas antes das mães (Campanha tem FK restrict para
// Lista e Modelo; Resposta referencia Envio, Campanha e Empresa; Envio
// referencia Campanha e Empresa; lista_empresas referencia Lista e Empresa).
export const ORDEM_EXCLUSAO = Object.freeze([
  'respostas',
  'envios',
  'campanhas',
  'lista_empresas',
  'listas',
  'modelos',
  'nao_aceitou_contato',
  'empresas',
]);

export const PADRAO_TELEFONE_FICTICIO = /^\+55119000000\d{2}$/;

const FIM_LEGENDA = 'Se não for do seu interesse, é só me avisar.';

/** Telefone fictício no padrão +55119000000NN (NN de 2 dígitos). */
export function telefoneFicticio(numero) {
  return `+55119${String(numero).padStart(8, '0')}`;
}

function idDeterministico(contaId, chave) {
  const hex = createHash('sha256').update(`${contaId}:${chave}`).digest('hex').slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function validarContaId(contaId) {
  if (typeof contaId !== 'string' || contaId.trim() === '') {
    throw new Error('montarSeed: contaId obrigatório.');
  }
}

/**
 * Monta todas as linhas fictícias de uma Conta, sem tocar no banco.
 * @param {string} contaId id da Conta criada por esta execução
 * @param {Date | string | number} [now] instante base das datas
 */
export function montarSeed(contaId, now = new Date()) {
  validarContaId(contaId);
  const base =
    now instanceof Date ? now.getTime() : typeof now === 'number' ? now : Date.parse(String(now));
  if (!Number.isFinite(base)) throw new Error('montarSeed: now inválido.');
  const em = (minutos) => new Date(base + minutos * 60_000).toISOString();
  const id = (chave) => idDeterministico(contaId, chave);

  const empresas = Array.from({ length: 8 }, (_, indice) => {
    const n = indice + 1;
    return {
      id: id(`empresa:${n}`),
      conta_id: contaId,
      cnpj: `9${String(n).padStart(13, '0')}`,
      razao_social: `Padaria Exemplo ${n} Ltda`,
      nome_fantasia: `Padaria Exemplo ${n}`,
      atividade_codigo: '4721102',
      atividade_descricao: 'Padaria e confeitaria (exemplo fictício)',
      cidade: 'São Paulo',
      uf: 'SP',
      situacao_codigo: '02',
      situacao: 'Ativa',
      celular: telefoneFicticio(n),
      eh_mei: false,
      criado_em: em(-240),
      atualizado_em: em(-240),
    };
  });

  const listas = [
    {
      id: id('lista:1'),
      conta_id: contaId,
      nome: 'Exemplo Lista 1',
      criado_em: em(-200),
    },
    {
      id: id('lista:2'),
      conta_id: contaId,
      nome: 'Exemplo Lista 2',
      criado_em: em(-190),
    },
  ];

  const lista_empresas = [
    ...empresas.slice(0, 5).map((empresa) => ({
      conta_id: contaId,
      lista_id: listas[0].id,
      empresa_id: empresa.id,
      criado_em: em(-195),
    })),
    ...empresas.slice(5).map((empresa) => ({
      conta_id: contaId,
      lista_id: listas[1].id,
      empresa_id: empresa.id,
      criado_em: em(-185),
    })),
  ];

  const modelos = [
    {
      id: id('modelo:1'),
      conta_id: contaId,
      nome: 'Exemplo Marketing 1',
      categoria: 'marketing',
      categoria_aprovada: 'marketing',
      status: 'aprovado',
      simulado: true,
      id_externo: null,
      idioma: 'pt_BR',
      imagem_url: 'https://example.invalid/exemplo-marketing-1.png',
      legenda: `Mensagem fictícia de marketing para o painel de exemplo. ${FIM_LEGENDA}`,
      balao_2: null,
      balao_3: null,
      criado_em: em(-300),
      atualizado_em: em(-280),
    },
    {
      id: id('modelo:2'),
      conta_id: contaId,
      nome: 'Exemplo Utilidade 1',
      categoria: 'utilidade',
      categoria_aprovada: 'utilidade',
      status: 'aprovado',
      simulado: true,
      id_externo: null,
      idioma: 'pt_BR',
      imagem_url: 'https://example.invalid/exemplo-utilidade-1.png',
      legenda: `Aviso fictício de utilidade para o painel de exemplo. ${FIM_LEGENDA}`,
      balao_2: null,
      balao_3: null,
      criado_em: em(-290),
      atualizado_em: em(-270),
    },
    {
      id: id('modelo:3'),
      conta_id: contaId,
      nome: 'Exemplo Em Análise 1',
      categoria: 'marketing',
      categoria_aprovada: null,
      status: 'pendente',
      simulado: true,
      id_externo: null,
      idioma: 'pt_BR',
      imagem_url: 'https://example.invalid/exemplo-analise-1.png',
      legenda: `Mensagem fictícia em análise para o painel de exemplo. ${FIM_LEGENDA}`,
      balao_2: null,
      balao_3: null,
      criado_em: em(-120),
      atualizado_em: em(-120),
    },
  ];

  const campanhaConcluidaId = id('campanha:1');
  const campanhaPausadaId = id('campanha:2');

  // Status final já no insert: nunca existe Campanha 'ativa' desta Conta.
  const campanhas = [
    {
      id: campanhaConcluidaId,
      conta_id: contaId,
      nome: 'Exemplo Concluída 1',
      lista_id: listas[0].id,
      modelo_id: modelos[0].id,
      quantidade: 5,
      dias: 1,
      empresas_por_dia: 5,
      baloes: [1],
      status: 'concluida',
      aviso_pausa: null,
      erro_pausa_codigo: null,
      pausa_em: null,
      criado_em: em(-180),
      atualizado_em: em(-30),
    },
    {
      id: campanhaPausadaId,
      conta_id: contaId,
      nome: 'Exemplo Pausada 1',
      lista_id: listas[1].id,
      modelo_id: modelos[1].id,
      quantidade: 2,
      dias: 1,
      empresas_por_dia: 2,
      baloes: [1],
      status: 'pausada',
      aviso_pausa: 'Pausada automaticamente: qualidade amarela no Número (exemplo fictício).',
      erro_pausa_codigo: null,
      pausa_em: em(-60),
      criado_em: em(-120),
      atualizado_em: em(-60),
    },
  ];

  const criarEnvio = (n, campanhaId, empresa, dados) => ({
    id: id(`envio:${n}`),
    conta_id: contaId,
    campanha_id: campanhaId,
    empresa_id: empresa.id,
    telefone_e164: empresa.celular,
    razao_social: empresa.razao_social,
    agendado_para: dados.agendado_para,
    status: dados.status,
    chave_idempotencia: `verify-painel:${contaId}:envio:${n}`,
    id_mensagem_externo: dados.id_mensagem_externo ?? null,
    tentativas: dados.tentativas ?? 0,
    ultimo_erro: dados.ultimo_erro ?? null,
    enviado_em: dados.enviado_em ?? null,
    criado_em: dados.criado_em ?? em(-180),
    atualizado_em: dados.atualizado_em ?? dados.enviado_em ?? dados.agendado_para,
  });

  const envios = [
    criarEnvio(1, campanhaConcluidaId, empresas[0], {
      status: 'entregue',
      agendado_para: em(-45),
      enviado_em: em(-40),
      tentativas: 1,
      id_mensagem_externo: `ficticio-envio:${contaId}:1`,
      criado_em: em(-46),
      atualizado_em: em(-40),
    }),
    criarEnvio(2, campanhaConcluidaId, empresas[1], {
      status: 'lida',
      agendado_para: em(-40),
      enviado_em: em(-35),
      tentativas: 1,
      id_mensagem_externo: `ficticio-envio:${contaId}:2`,
      criado_em: em(-41),
      atualizado_em: em(-20),
    }),
    criarEnvio(3, campanhaConcluidaId, empresas[2], {
      status: 'respondida',
      agendado_para: em(-35),
      enviado_em: em(-30),
      tentativas: 1,
      id_mensagem_externo: `ficticio-envio:${contaId}:3`,
      criado_em: em(-36),
      atualizado_em: em(-10),
    }),
    criarEnvio(4, campanhaConcluidaId, empresas[3], {
      status: 'falhou',
      agendado_para: em(-15),
      tentativas: 1,
      ultimo_erro: 'Falha fictícia de exemplo',
      criado_em: em(-16),
      atualizado_em: em(-15),
    }),
    criarEnvio(5, campanhaConcluidaId, empresas[4], {
      status: 'incerto',
      agendado_para: em(-12),
      enviado_em: em(-10),
      tentativas: 1,
      ultimo_erro: 'Falha ambígua fictícia de exemplo',
      criado_em: em(-13),
      atualizado_em: em(-8),
    }),
    // na_fila só existe na Campanha pausada; o claim ignora c.status <> 'ativa'.
    criarEnvio(6, campanhaPausadaId, empresas[5], {
      status: 'na_fila',
      agendado_para: em(30),
      criado_em: em(-60),
      atualizado_em: em(-60),
    }),
    criarEnvio(7, campanhaPausadaId, empresas[6], {
      status: 'na_fila',
      agendado_para: em(45),
      criado_em: em(-60),
      atualizado_em: em(-60),
    }),
  ];

  const respostas = [
    {
      id: id('resposta:1'),
      conta_id: contaId,
      envio_id: envios[0].id,
      campanha_id: campanhaConcluidaId,
      empresa_id: empresas[0].id,
      telefone_e164: empresas[0].celular,
      razao_social: empresas[0].razao_social,
      texto: 'Tenho interesse, pode me chamar (exemplo fictício)',
      tipo_mensagem: 'text',
      id_mensagem_externo: `ficticio-resposta:${contaId}:1`,
      classificacao: 'outro',
      custo_ia_usd: 0,
      recebida_em: em(-12),
      criado_em: em(-12),
      lida_em: null,
    },
    {
      id: id('resposta:2'),
      conta_id: contaId,
      envio_id: envios[1].id,
      campanha_id: campanhaConcluidaId,
      empresa_id: empresas[1].id,
      telefone_e164: empresas[1].celular,
      razao_social: empresas[1].razao_social,
      texto: 'Qual o preço? (exemplo fictício)',
      tipo_mensagem: 'text',
      id_mensagem_externo: `ficticio-resposta:${contaId}:2`,
      classificacao: 'outro',
      custo_ia_usd: 0,
      recebida_em: em(-10),
      criado_em: em(-10),
      lida_em: em(-9),
    },
    {
      id: id('resposta:3'),
      conta_id: contaId,
      envio_id: null,
      campanha_id: null,
      empresa_id: empresas[7].id,
      telefone_e164: empresas[7].celular,
      razao_social: empresas[7].razao_social,
      texto: 'sair',
      tipo_mensagem: 'text',
      id_mensagem_externo: `ficticio-resposta:${contaId}:3`,
      classificacao: 'sair',
      custo_ia_usd: 0,
      recebida_em: em(-6),
      criado_em: em(-6),
      lida_em: null,
    },
  ];

  const nao_aceitou_contato = [
    {
      id: id('nao_aceitou:1'),
      conta_id: contaId,
      telefone_e164: telefoneFicticio(9),
      motivo: 'Respondeu "sair" (exemplo fictício)',
      criado_em: em(-5),
    },
  ];

  return {
    contaId,
    empresas,
    listas,
    lista_empresas,
    modelos,
    campanhas,
    envios,
    respostas,
    nao_aceitou_contato,
  };
}

/** Pares [tabela, linhas] na ordem segura de inserção. */
export function linhasParaInserir(seed) {
  return TABELAS_SEED.map((tabela) => [tabela, seed[tabela]]);
}

/** Pares [tabela, linhas] na ordem segura de exclusão. */
export function linhasParaExcluir(seed) {
  return ORDEM_EXCLUSAO.map((tabela) => [tabela, seed[tabela]]);
}
