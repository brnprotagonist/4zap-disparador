export interface RemocaoPorRegra {
  regra: string;
  rotulo: string;
  quantidade: number;
}

export interface ListaResumoUi {
  id: string;
  nome: string;
  quantidadeEmpresas: number;
  prontas: number;
  removidas: { regra: string; quantidade: number }[];
}

export interface EmpresaLimpaUi {
  cnpj: string;
  razaoSocial: string;
  celular?: string | null;
}

export interface PreviaLimpaUi {
  listaId: string;
  totalNaLista: number;
  limpas: EmpresaLimpaUi[];
  removidasPorRegra: RemocaoPorRegra[];
  meiNaoChecado: number;
}

export interface NaoAceitouUi {
  id: string;
  telefoneE164: string;
  motivo: string;
}
