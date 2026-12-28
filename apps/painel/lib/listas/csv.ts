import { normalizarTelefoneBrasil } from '@4zap/empresas';

/**
 * Planilha CSV da aba Listas (CONTEXT.md: Empresa importada por planilha).
 * Parser puro: separa linhas aceitas (telefone normalizado para E.164,
 * só celular) das recusadas, cada uma com o motivo. Sem cabeçalho
 * reconhecível, a ordem padrão das colunas é
 * cnpj, razao_social, celular.
 */

export interface EmpresaDoCsv {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  /** Celular em E.164; linha aceita sempre tem celular válido. */
  celular: string;
  cidade: string;
  uf: string;
  situacaoCodigo: string;
  situacao: string;
  /** false quando a planilha não traz a coluna ou a célula está vazia. */
  situacaoInformada: boolean;
  /** null quando a planilha não diz se é MEI (sem a coluna ou valor fora de sim/não). */
  ehMei: boolean | null;
}

const MEI_SIM = ['sim', 's', 'true', '1'];
const MEI_NAO = ['não', 'nao', 'n', 'false', '0'];

function meiDaPlanilha(valor: string): boolean | null {
  if (MEI_SIM.includes(valor)) return true;
  if (MEI_NAO.includes(valor)) return false;
  return null;
}

export type MotivoRecusaCsv =
  'cnpjAusenteOuInvalido' | 'nomeAusente' | 'telefoneInvalido' | 'telefoneFixo' | 'duplicado';

export const ROTULOS_MOTIVO_RECUSA_CSV: Readonly<Record<MotivoRecusaCsv, string>> = {
  cnpjAusenteOuInvalido: 'CNPJ ausente ou inválido',
  nomeAusente: 'nome ausente',
  telefoneInvalido: 'telefone inválido',
  telefoneFixo: 'telefone fixo (só celular)',
  duplicado: 'duplicado',
};

export interface LinhaRecusadaCsv {
  /** Número da linha no arquivo (cabeçalho é a linha 1). */
  linha: number;
  motivo: MotivoRecusaCsv;
  conteudo: string;
}

export interface ResultadoAnaliseCsv {
  aceitas: EmpresaDoCsv[];
  recusadas: LinhaRecusadaCsv[];
  /** Linhas de dados do arquivo (sem o cabeçalho), aceitas + recusadas. */
  totalLinhas: number;
}

type ColunaCsv =
  'cnpj' | 'razaoSocial' | 'nomeFantasia' | 'celular' | 'cidade' | 'uf' | 'situacao' | 'mei';

const ALIASES: ReadonlyArray<readonly [ColunaCsv, readonly string[]]> = [
  ['cnpj', ['cnpj']],
  ['razaoSocial', ['razao_social', 'razao social', 'nome', 'empresa', 'razaosocial']],
  ['nomeFantasia', ['nome_fantasia', 'nome fantasia', 'fantasia']],
  ['celular', ['celular', 'telefone', 'whatsapp', 'fone', 'cel']],
  ['cidade', ['cidade']],
  ['uf', ['uf', 'estado']],
  ['situacao', ['situacao', 'situação', 'status']],
  ['mei', ['mei', 'eh_mei', 'eh mei']],
];

function normalizarCabecalho(valor: string): string {
  return valor
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** Divide uma linha do CSV respeitando aspas duplas ("" escapa a aspa). */
function dividirLinhaCsv(linha: string, delimitador: string): string[] {
  const campos: string[] = [];
  let campo = '';
  let entreAspas = false;
  for (let indice = 0; indice < linha.length; indice += 1) {
    const caractere = linha[indice] ?? '';
    if (entreAspas) {
      if (caractere === '"') {
        if (linha[indice + 1] === '"') {
          campo += '"';
          indice += 1;
        } else {
          entreAspas = false;
        }
      } else {
        campo += caractere;
      }
    } else if (caractere === '"') {
      entreAspas = true;
    } else if (caractere === delimitador) {
      campos.push(campo);
      campo = '';
    } else {
      campo += caractere;
    }
  }
  campos.push(campo);
  return campos.map((item) => item.trim());
}

function delimitadorDaPrimeiraLinha(primeiraLinha: string): string {
  const pontoEVirgula = primeiraLinha.split(';').length;
  const virgula = primeiraLinha.split(',').length;
  return pontoEVirgula > virgula ? ';' : ',';
}

function colunasDoCabecalho(campos: string[]): Map<ColunaCsv, number> | undefined {
  const mapa = new Map<ColunaCsv, number>();
  campos.forEach((campo, indice) => {
    const normalizado = normalizarCabecalho(campo);
    for (const [coluna, aliases] of ALIASES) {
      if (aliases.includes(normalizado) && !mapa.has(coluna)) {
        mapa.set(coluna, indice);
      }
    }
  });
  return mapa.has('cnpj') && mapa.has('celular') ? mapa : undefined;
}

/**
 * Analisa o texto da planilha. Ordem das recusas por linha:
 * CNPJ → nome → telefone inválido → telefone fixo → duplicado (CNPJ
 * repetido no arquivo). Telefone repetido em CNPJ diferente não recusa
 * aqui: quem corta é a lista limpa (telefone em vários CNPJs).
 */
export function analisarCsv(texto: string): ResultadoAnaliseCsv {
  const linhas = texto.replace(/^\uFEFF/, '').split(/\r?\n/);
  const primeiraNaoVazia = linhas.find((linha) => linha.trim().length > 0) ?? '';
  const delimitador = delimitadorDaPrimeiraLinha(primeiraNaoVazia);
  const cabecalho = colunasDoCabecalho(dividirLinhaCsv(primeiraNaoVazia, delimitador));

  const padrao = new Map<ColunaCsv, number>([
    ['cnpj', 0],
    ['razaoSocial', 1],
    ['celular', 2],
  ]);
  const colunas = cabecalho ?? padrao;
  const indiceCabecalho = linhas.indexOf(primeiraNaoVazia);

  const aceitas: EmpresaDoCsv[] = [];
  const recusadas: LinhaRecusadaCsv[] = [];
  const cnpjsVistos = new Set<string>();

  for (let indice = 0; indice < linhas.length; indice += 1) {
    const linha = linhas[indice] ?? '';
    if (linha.trim().length === 0) continue;
    if (cabecalho !== undefined && indice === indiceCabecalho) continue;
    const numeroLinha = indice + 1;
    const campos = dividirLinhaCsv(linha, delimitador);
    const valor = (coluna: ColunaCsv): string => {
      const posicao = colunas.get(coluna);
      return posicao === undefined ? '' : (campos[posicao] ?? '');
    };
    const recusar = (motivo: MotivoRecusaCsv): void => {
      recusadas.push({ linha: numeroLinha, motivo, conteudo: linha.trim() });
    };

    const cnpj = valor('cnpj').replace(/\D/g, '');
    if (cnpj.length !== 14) {
      recusar('cnpjAusenteOuInvalido');
      continue;
    }
    const razaoSocial = valor('razaoSocial').trim();
    if (razaoSocial.length === 0) {
      recusar('nomeAusente');
      continue;
    }
    const telefoneBruto = valor('celular').trim();
    const normalizado =
      telefoneBruto.length > 0 ? normalizarTelefoneBrasil(telefoneBruto) : undefined;
    if (normalizado === undefined) {
      recusar('telefoneInvalido');
      continue;
    }
    if (!normalizado.ehCelular) {
      recusar('telefoneFixo');
      continue;
    }
    if (cnpjsVistos.has(cnpj)) {
      recusar('duplicado');
      continue;
    }
    cnpjsVistos.add(cnpj);

    const nomeFantasia = valor('nomeFantasia').trim();
    const situacaoBruta = valor('situacao').trim();
    const situacaoInformada = situacaoBruta !== '';
    const situacaoCodigo = situacaoInformada ? situacaoBruta.toUpperCase() : 'ACTIVE';
    const situacao = !situacaoInformada
      ? 'ativa'
      : situacaoCodigo === 'ACTIVE'
        ? 'ativa'
        : situacaoBruta.toLowerCase();
    const meiBruto = valor('mei').trim().toLowerCase();
    aceitas.push({
      cnpj,
      razaoSocial,
      ...(nomeFantasia.length > 0 ? { nomeFantasia } : {}),
      celular: normalizado.e164,
      cidade: valor('cidade').trim(),
      uf: valor('uf').trim().toUpperCase(),
      situacaoCodigo,
      situacao,
      situacaoInformada,
      ehMei: meiDaPlanilha(meiBruto),
    });
  }

  return { aceitas, recusadas, totalLinhas: aceitas.length + recusadas.length };
}
