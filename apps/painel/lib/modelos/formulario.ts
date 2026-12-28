/**
 * Peças puras do formulário de Modelo: rótulos de Tipo com o preço lido de
 * lib/campanhas/custo.ts e o mapa de erros da validação para cada campo.
 */

import { CUSTO_POR_BALAO_CENTAVOS } from '../campanhas/custo';

export type CategoriaFormulario = 'marketing' | 'utilidade';

export type CampoFormulario = 'nome' | 'tipo' | 'texto' | 'foto' | 'balao2' | 'balao3';

export interface OpcaoTipo {
  valor: CategoriaFormulario;
  rotulo: string;
}

/** Preço em reais por balão, em centavos fracionados (ex.: 3,5 centavos). */
export function formatarPrecoPorBalao(centavos: number): string {
  return (centavos / 100)
    .toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    })
    .replace(/\u00a0/g, ' ');
}

export const OPCOES_TIPO: readonly OpcaoTipo[] = [
  {
    valor: 'marketing',
    rotulo: `Marketing, ${formatarPrecoPorBalao(CUSTO_POR_BALAO_CENTAVOS.marketing)}`,
  },
  {
    valor: 'utilidade',
    rotulo: `Aviso de pedido, ${formatarPrecoPorBalao(CUSTO_POR_BALAO_CENTAVOS.utilidade)}`,
  },
];

export interface ErrosClassificados {
  campos: Partial<Record<CampoFormulario, string>>;
  gerais: string[];
}

function campoDoErro(erro: string): CampoFormulario | null {
  if (erro.startsWith('Nome do modelo') || erro.includes('já existe um modelo com esse nome')) {
    return 'nome';
  }
  if (erro.startsWith('Categoria inválida') || erro.startsWith('Texto com cara de promoção')) {
    return 'tipo';
  }
  if (erro.startsWith('Foto do cabeçalho')) return 'foto';
  if (erro.startsWith('Legenda') || erro.startsWith('O modelo termina')) return 'texto';
  if (erro.startsWith('2º balão')) return 'balao2';
  if (erro.startsWith('3º balão')) return 'balao3';
  return null;
}

/** Separa os erros devolvidos por validarModelo/API por campo, mantendo os gerais. */
export function classificarErros(erros: readonly string[]): ErrosClassificados {
  const campos: Partial<Record<CampoFormulario, string>> = {};
  const gerais: string[] = [];
  for (const erro of erros) {
    const campo = campoDoErro(erro);
    if (campo === null) {
      gerais.push(erro);
      continue;
    }
    const anterior = campos[campo];
    campos[campo] = anterior ? `${anterior} ${erro}` : erro;
  }
  return { campos, gerais };
}
