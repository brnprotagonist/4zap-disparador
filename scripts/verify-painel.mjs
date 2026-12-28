// Orquestrador da skill verify-painel (.claude/skills/verify-painel/SKILL.md).
//
// Fluxo: lê ~/.4zap/.env (sem imprimir valores) -> aplica migrations pendentes
// no projeto 4zap -> cria usuário+Conta fictícios via API admin (service_role)
// -> semeia dados fictícios da própria Conta pela REST (service_role) -> roda
// o Playwright (e2e/verify-painel/) que sobe o painel, faz login, caminha pela
// navegação nova em desktop e mobile e tira screenshots -> apaga tudo pelo id
// da Conta criada e confere contagem 0 em cada tabela semeada.
//
// Rodar a partir da raiz do repo: node scripts/verify-painel.mjs
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import console from 'node:console';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { setTimeout as esperar } from 'node:timers/promises';
import { URL, fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import {
  linhasParaInserir,
  montarSeed,
  ORDEM_EXCLUSAO,
  TABELAS_SEED,
} from './verify-painel-dados.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REF_PROJETO_4ZAP = 'bdixxbivccwhshdevtnk'; // AGENTS.md: projeto Supabase `4zap`, sa-east-1.
const PORTA = Number(process.env.VERIFY_PAINEL_PORT ?? 3110);
const CARIMBO = new Date().toISOString().replace(/[:.]/g, '-');
const DIR_EVIDENCIA = join(homedir(), '.local', '4zap-evidencias', CARIMBO);

function carregarEnvLocal() {
  const caminho = join(homedir(), '.4zap', '.env');
  if (!existsSync(caminho)) {
    throw new Error(`~/.4zap/.env não encontrado (esperado em ${caminho}).`);
  }
  const env = {};
  for (const linha of readFileSync(caminho, 'utf8').split(/\r?\n/)) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) continue;
    const indice = limpa.indexOf('=');
    if (indice <= 0) continue;
    const nome = limpa.slice(0, indice).trim();
    let valor = limpa.slice(indice + 1).trim();
    if (
      (valor.startsWith('"') && valor.endsWith('"')) ||
      (valor.startsWith("'") && valor.endsWith("'"))
    ) {
      valor = valor.slice(1, -1);
    }
    env[nome] = valor;
  }
  return env;
}

function citar(arg) {
  if (process.platform === 'win32') {
    return `"${String(arg).replace(/(["%])/g, '^$1')}"`;
  }
  return `'${String(arg).replace(/'/g, `'\\''`)}'`;
}

let filhoAtual = null;

// Roda um comando e devolve {code, saida}; nunca ecoa segredos (redige antes).
function rodar(comando, args, opcoes = {}) {
  const segredos = opcoes.segredos ?? [];
  const ehWin = process.platform === 'win32';
  return new Promise((resolvePromise) => {
    const filho = spawn(
      ehWin ? `${citar(comando)} ${args.map(citar).join(' ')}` : comando,
      ehWin ? [] : args,
      {
        cwd: opcoes.cwd ?? RAIZ,
        env: { ...process.env, ...(opcoes.env ?? {}) },
        shell: ehWin,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    filhoAtual = filho;
    let saida = '';
    const coletar = (prefixo) => (chunk) => {
      let texto = chunk.toString();
      for (const segredo of segredos) {
        if (segredo) texto = texto.split(segredo).join('***');
      }
      saida += texto;
      if (opcoes.ecoar) process.stdout.write(prefixo === 'err' ? texto : texto);
    };
    filho.stdout?.on('data', coletar('out'));
    filho.stderr?.on('data', coletar('err'));
    filho.on('error', (erro) => resolvePromise({ code: -1, saida: `${saida}\n${erro.message}` }));
    filho.on('close', (code) => {
      if (filhoAtual === filho) filhoAtual = null;
      resolvePromise({ code: code ?? -1, saida });
    });
  });
}

function portaLivre(porta) {
  return new Promise((resolvePromise) => {
    const servidor = createServer();
    servidor.once('error', () => resolvePromise(false));
    servidor.listen(porta, '127.0.0.1', () => servidor.close(() => resolvePromise(true)));
  });
}

const ENV = carregarEnvLocal();
const OBRIGATORIAS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_DB_SENHA',
];
const faltando = OBRIGATORIAS.filter((nome) => !ENV[nome]);
if (faltando.length > 0) {
  console.error(`Faltam variáveis em ~/.4zap/.env (só nomes): ${faltando.join(', ')}`);
  process.exit(1);
}
// Ambiente já definido tem prioridade; nunca sobrescrever com o arquivo.
for (const [nome, valor] of Object.entries(ENV)) {
  if (!process.env[nome]) process.env[nome] = valor;
}

const URL_SUPABASE = ENV.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, '');
const REF = new URL(URL_SUPABASE).host.split('.')[0];
const CABECALHOS_ADMIN = {
  apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
  'Content-Type': 'application/json',
};

async function rest(caminho, opcoes = {}) {
  const resposta = await globalThis.fetch(`${URL_SUPABASE}${caminho}`, {
    ...opcoes,
    headers: { ...CABECALHOS_ADMIN, ...(opcoes.headers ?? {}) },
  });
  const texto = await resposta.text();
  let corpo = texto;
  try {
    corpo = JSON.parse(texto);
  } catch {
    // Resposta sem JSON (ex.: 204 vazio): fica o texto cru.
  }
  return { status: resposta.status, corpo };
}

async function contasExiste() {
  const { status } = await rest('/rest/v1/contas?select=id&limit=1');
  return status !== 404;
}

// psql pelo pooler de sessão do projeto 4zap (sa-east-1). Só é usado como
// reserva quando a CLI `supabase` ou o REST (service_role) não bastam.
function psql(sql) {
  return rodar(
    'psql',
    [
      '-h',
      'aws-0-sa-east-1.pooler.supabase.com',
      '-p',
      '5432',
      '-U',
      `postgres.${REF}`,
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-Atc',
      sql,
    ],
    { env: { PGPASSWORD: ENV.SUPABASE_DB_SENHA }, segredos: [ENV.SUPABASE_DB_SENHA] },
  );
}

// A CLI lê a senha de SUPABASE_DB_PASSWORD: em argv (--password) ela ficaria visível no `ps`.
function supabase(args) {
  // Dentro de um agente a CLI troca a tabela por JSON; --agent=no mantém o texto.
  return rodar('supabase', [...args, '--agent=no', `--remote=${REF}`], {
    env: { SUPABASE_DB_PASSWORD: ENV.SUPABASE_DB_SENHA },
    segredos: [ENV.SUPABASE_DB_SENHA, ENV.SUPABASE_SERVICE_ROLE_KEY],
  });
}

// `supabase migration list` imprime a tabela "Local | Remote | Time (UTC)";
// pendente é a versão que só tem a coluna Local preenchida.
function migrationsPendentes(saida) {
  const linhas = stripVTControlCharacters(saida)
    .split(/\r?\n/)
    .map((linha) => linha.split('|').map((celula) => celula.replaceAll('`', '').trim()))
    .filter(
      (celulas) => celulas.length >= 2 && (/^\d+$/.test(celulas[0]) || /^\d+$/.test(celulas[1])),
    );
  if (linhas.length === 0) return null;
  return linhas.filter(([local, remota]) => local && !remota).map(([local]) => local);
}

async function aplicarMigrations() {
  const tempExistia = existsSync(join(RAIZ, 'supabase', '.temp'));
  try {
    const lista = await supabase(['migration', 'list']);
    if (lista.code !== 0) {
      process.stdout.write(lista.saida);
      throw new Error(`supabase migration list falhou (código ${lista.code}); ver saída acima.`);
    }
    const pendentes = migrationsPendentes(lista.saida);
    if (pendentes === null) {
      process.stdout.write(lista.saida);
      throw new Error(
        'supabase migration list: tabela de versões não reconhecida; ver saída acima.',
      );
    }
    if (pendentes.length === 0) {
      console.log('migrations: nenhuma pendente no projeto 4zap.');
      return;
    }
    console.log(
      `migrations: pendentes ${pendentes.join(', ')}; aplicando no projeto 4zap (banco de ` +
        'construção/demo até a primeira campanha real — AGENTS.md, "Segredos e banco").',
    );
    const push = await supabase(['db', 'push', '--yes']);
    process.stdout.write(push.saida);
    if (push.code !== 0) {
      throw new Error(`supabase db push falhou (código ${push.code}); ver saída acima.`);
    }
  } finally {
    if (!tempExistia) rmSync(join(RAIZ, 'supabase', '.temp'), { recursive: true, force: true });
  }
  // PostgREST pode demorar a enxergar a tabela recém-criada (schema cache).
  let existe = false;
  for (let tentativa = 0; tentativa < 10 && !existe; tentativa++) {
    existe = await contasExiste();
    if (!existe) await esperar(3000);
  }
  if (!existe) {
    throw new Error('migrations aplicadas, mas public.contas continua ausente via REST.');
  }
  console.log('migrations: ok (public.contas existe no schema do projeto).');
}

async function criarUsuarioEConta(email, senha, registrar) {
  const criado = await rest('/auth/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify({ email, password: senha, email_confirm: true }),
  });
  // Registra o id antes de validar a resposta: se algo falhar daqui em
  // diante, o finally do chamador ainda consegue apagar este usuário.
  if (criado.corpo?.id) registrar({ userId: criado.corpo.id });
  if (![200, 201].includes(criado.status) || !criado.corpo?.id) {
    throw new Error(`falha ao criar usuário de teste (HTTP ${criado.status}).`);
  }
  const userId = criado.corpo.id;
  let contaId = null;
  try {
    const conta = await rest('/rest/v1/contas', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ nome: `Verify Painel ${CARIMBO}` }),
    });
    if (conta.status === 201 && Array.isArray(conta.corpo) && conta.corpo[0]?.id) {
      contaId = conta.corpo[0].id;
    }
    if (!contaId) {
      const viaSql = await psql(
        `insert into public.contas (nome) values ('Verify Painel ${CARIMBO}') returning id;`,
      );
      // A saída do psql termina com o tag "INSERT 0 1": o id é a linha UUID.
      contaId = viaSql.saida.match(
        /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
      )?.[0];
      if (viaSql.code !== 0 || !contaId) throw new Error('falha ao criar Conta (REST e psql).');
    }
    registrar({ contaId });
    const vinculo = await rest('/rest/v1/conta_usuarios', {
      method: 'POST',
      body: JSON.stringify({ conta_id: contaId, user_id: userId }),
    });
    if (vinculo.status !== 201) {
      const viaSql = await psql(
        `insert into public.conta_usuarios (conta_id, user_id) values ('${contaId}', '${userId}');`,
      );
      if (viaSql.code !== 0) throw new Error('falha ao vincular usuário à Conta (REST e psql).');
    }
  } catch (erro) {
    await apagar({ userId, contaId });
    throw erro;
  }
  return { userId, contaId };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validarUuid(valor) {
  if (!UUID.test(valor ?? '')) throw new Error('id de Conta inválido para operação no banco.');
}

// Semeia só linhas da Conta criada por esta execução, pela REST com a
// service_role (migration 0006 dá os grants). A ordem e o status final das
// Campanhas são conferidos antes de qualquer INSERT: nunca pode existir
// Campanha 'ativa' que o pg_cron da produção reivindique.
async function semear(contaId) {
  validarUuid(contaId);
  const seed = montarSeed(contaId, new Date());
  for (const campanha of seed.campanhas) {
    if (campanha.status === 'ativa') {
      throw new Error('seed recusado: Campanha ativa poderia ser enviada pela fila de produção.');
    }
  }
  const campanhaPorId = new Map(seed.campanhas.map((campanha) => [campanha.id, campanha]));
  for (const envio of seed.envios) {
    if (envio.status === 'na_fila' && campanhaPorId.get(envio.campanha_id)?.status !== 'pausada') {
      throw new Error('seed recusado: Envio na_fila só pode existir em Campanha pausada.');
    }
  }
  // Sem trajetória o painel bloqueia o disparo. Degrau 250 porque a fila usa o
  // menor limite entre as Contas: assim a Conta de teste nunca reduz o das outras.
  // A exclusão da Conta apaga esta linha em cascata.
  const dia = new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);
  const trajetoria = {
    conta_id: contaId,
    resposta_conexao: 'usado',
    origem: 'usado',
    inicio: dia,
    degrau: 250,
    degrau_desde: dia,
    limite_diario: 250,
  };
  for (const [tabela, linhas] of [
    ['aquecimento_numero', [trajetoria]],
    ...linhasParaInserir(seed),
  ]) {
    if (linhas.length === 0) continue;
    const resposta = await rest(`/rest/v1/${tabela}`, {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(linhas),
    });
    if (resposta.status !== 201) {
      const detalhe =
        typeof resposta.corpo === 'string'
          ? resposta.corpo.slice(0, 300)
          : JSON.stringify(resposta.corpo).slice(0, 300);
      throw new Error(`falha ao semear ${tabela} (HTTP ${resposta.status}): ${detalhe}`);
    }
  }
  return seed;
}

// Apaga estritamente pelo id da Conta criada, filhas antes das mães (Fks de
// 0002/0003/0004/0005/0007). Nunca toca em outra Conta ou outro usuário.
async function apagar({ userId, contaId }) {
  const pendencias = [];
  if (contaId) {
    validarUuid(contaId);
    for (const tabela of ORDEM_EXCLUSAO) {
      const apagou = await rest(`/rest/v1/${tabela}?conta_id=eq.${contaId}`, {
        method: 'DELETE',
        headers: { Prefer: 'return=minimal' },
      });
      if (apagou.status !== 204 && apagou.status !== 200) {
        const viaSql = await psql(`delete from public.${tabela} where conta_id = '${contaId}';`);
        if (viaSql.code !== 0) pendencias.push(`${tabela}:${apagou.status}/${viaSql.code}`);
      }
    }
    const apagouConta = await rest(`/rest/v1/contas?id=eq.${contaId}`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
    if (apagouConta.status !== 204 && apagouConta.status !== 200) {
      const viaSql = await psql(`delete from public.contas where id = '${contaId}';`);
      if (viaSql.code !== 0) pendencias.push(`contas:${apagouConta.status}/${viaSql.code}`);
    }
  }
  if (userId) {
    const apagou = await rest(`/auth/v1/admin/users/${userId}`, { method: 'DELETE' });
    if (apagou.status !== 200 && apagou.status !== 204) pendencias.push(`auth:${apagou.status}`);
  }
  return pendencias;
}

async function contarRestantes(tabela, contaId) {
  const { status, corpo } = await rest(`/rest/v1/${tabela}?conta_id=eq.${contaId}&select=conta_id`);
  if (status === 200 && Array.isArray(corpo)) return corpo.length;
  // service_role sem grant na tabela (403): confere a contagem via psql.
  const viaSql = await psql(`select count(*) from public.${tabela} where conta_id = '${contaId}';`);
  const n = Number.parseInt(viaSql.saida.trim().split(/\r?\n/).filter(Boolean).pop() ?? '', 10);
  return Number.isNaN(n) ? -1 : n;
}

async function verificarLimpeza({ userId, contaId }) {
  const tabelas = {};
  let contasRestantes = 0;
  let usuarioResta = 0;
  if (contaId) {
    validarUuid(contaId);
    for (const tabela of TABELAS_SEED) {
      tabelas[tabela] = await contarRestantes(tabela, contaId);
    }
    const { status, corpo } = await rest(`/rest/v1/contas?id=eq.${contaId}&select=id`);
    if (status === 200 && Array.isArray(corpo)) {
      contasRestantes = corpo.length;
    } else {
      // service_role sem grant na tabela (403): confere a contagem via psql.
      const viaSql = await psql(`select count(*) from public.contas where id = '${contaId}';`);
      const n = Number.parseInt(viaSql.saida.trim().split(/\r?\n/).filter(Boolean).pop() ?? '', 10);
      contasRestantes = Number.isNaN(n) ? -1 : n;
    }
  }
  if (userId) {
    const { status } = await rest(`/auth/v1/admin/users/${userId}`);
    usuarioResta = status === 404 ? 0 : 1;
  }
  return { tabelas, contasRestantes, usuarioResta };
}

mkdirSync(DIR_EVIDENCIA, { recursive: true });
const criados = { userId: null, contaId: null };
let codigoPlaywright = 1;
let codigoSinal = null;
let limpeza = null;
let restosLimpeza = null;

function limparEResumir() {
  limpeza ??= (async () => {
    if (criados.userId || criados.contaId) {
      const pendencias = await apagar(criados);
      if (pendencias.length > 0) {
        console.error(`cleanup: falhas ao apagar (${pendencias.join(', ')}).`);
      }
    }
    const restos = await verificarLimpeza(criados);
    restosLimpeza = restos;
    const fotos = readdirSync(DIR_EVIDENCIA).filter((nome) => nome.endsWith('.png'));
    const linhasTabelas = TABELAS_SEED.map(
      (tabela) => `cleanup ${tabela} restantes: ${restos.tabelas[tabela] ?? 0}`,
    );
    const portaFinalLivre = await portaLivre(PORTA);
    writeFileSync(
      join(DIR_EVIDENCIA, 'resumo.txt'),
      [
        `carimbo: ${CARIMBO}`,
        `projeto supabase: ${REF}`,
        `porta do painel: ${PORTA}`,
        `playwright exit: ${codigoPlaywright}`,
        ...(codigoSinal === null ? [] : [`interrompido por sinal: código ${codigoSinal}`]),
        `screenshots: ${fotos.length}`,
        ...fotos.map((nome) => `screenshot: ${nome}`),
        ...linhasTabelas,
        `cleanup contas restantes: ${restos.contasRestantes}`,
        `cleanup usuário restante: ${restos.usuarioResta}`,
        `porta livre ao final: ${portaFinalLivre}`,
        '',
      ].join('\n'),
    );
    console.log(
      `cleanup: ${TABELAS_SEED.map((tabela) => `${tabela}=${restos.tabelas[tabela] ?? 0}`).join(' ')}`,
    );
    console.log(
      `cleanup: contas restantes=${restos.contasRestantes} usuário restante=${restos.usuarioResta}`,
    );
    console.log(`cleanup: porta ${PORTA} livre=${portaFinalLivre}`);
    console.log(`evidência: ${DIR_EVIDENCIA}`);
    console.log(`screenshots: ${fotos.length} em ${DIR_EVIDENCIA}`);
  })();
  return limpeza;
}

// Ctrl+C ou kill pulariam o finally: a mesma limpeza roda aqui antes de sair.
for (const [sinal, codigo] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
]) {
  process.once(sinal, () => {
    console.error(`verify-painel: ${sinal} recebido; limpando antes de sair.`);
    codigoSinal = codigo;
    filhoAtual?.kill(sinal);
    limparEResumir().finally(() => process.exit(codigo));
  });
}

try {
  if (REF !== REF_PROJETO_4ZAP) {
    throw new Error(
      `NEXT_PUBLIC_SUPABASE_URL aponta para o projeto ${REF}; esta skill só mira o 4zap (${REF_PROJETO_4ZAP}).`,
    );
  }
  console.log(`doctor: projeto ${REF} ok; porta ${PORTA} deve estar livre (servidor é da skill).`);
  if (!(await portaLivre(PORTA))) {
    throw new Error(`porta ${PORTA} ocupada; suba nada em paralelo ou use VERIFY_PAINEL_PORT.`);
  }
  console.log('doctor: porta livre. Evidência fora do Git em:', DIR_EVIDENCIA);

  await aplicarMigrations();

  const email = `verify-painel-${Date.now()}@example.invalid`;
  const senha = `Vp!${Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(18))).toString('base64url')}`;
  await criarUsuarioEConta(email, senha, (parcial) => Object.assign(criados, parcial));
  console.log(`teste: usuário fictício criado (${email}) e vinculado à Conta de teste.`);

  const seed = await semear(criados.contaId);
  console.log(
    `seed: ${seed.empresas.length} empresas, ${seed.listas.length} listas, ` +
      `${seed.lista_empresas.length} vínculos, ${seed.modelos.length} modelos, ` +
      `${seed.campanhas.length} campanhas (${seed.campanhas.map((c) => c.status).join(', ')}), ` +
      `${seed.envios.length} envios, ${seed.respostas.length} respostas, ` +
      `${seed.nao_aceitou_contato.length} em Não aceitou contato.`,
  );

  const playwright = await rodar(
    'pnpm',
    ['exec', 'playwright', 'test', '--config', 'e2e/verify-painel/playwright.verify.config.ts'],
    {
      ecoar: true,
      env: {
        VERIFY_PAINEL_PORT: String(PORTA),
        VERIFY_EVIDENCE_DIR: DIR_EVIDENCIA,
        VERIFY_EMAIL: email,
        VERIFY_PASSWORD: senha,
      },
      segredos: [senha, ENV.SUPABASE_SERVICE_ROLE_KEY, ENV.SUPABASE_DB_SENHA],
    },
  );
  codigoPlaywright = playwright.code;
  console.log(`playwright: código de saída ${codigoPlaywright}.`);
} catch (erro) {
  console.error(`verify-painel falhou: ${erro.message}`);
  codigoPlaywright = codigoPlaywright === 1 && criados.userId ? 1 : codigoPlaywright || 1;
} finally {
  await limparEResumir();
}
if (restosLimpeza) {
  const algumResto =
    restosLimpeza.contasRestantes !== 0 ||
    restosLimpeza.usuarioResta !== 0 ||
    TABELAS_SEED.some((tabela) => (restosLimpeza.tabelas[tabela] ?? 0) !== 0);
  if (algumResto) {
    console.error('cleanup: sobraram linhas; código de saída diferente de 0.');
    if (codigoPlaywright === 0) codigoPlaywright = 1;
  }
}
process.exit(codigoSinal ?? codigoPlaywright);
