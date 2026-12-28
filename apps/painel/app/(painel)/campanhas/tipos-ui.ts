import type { ResumoAquecimento } from '@/lib/aquecimento/trajetoria';
import type { CampanhaGuardada, OpcaoLista, OpcaoModelo, UsoKapsoMes } from '@/lib/campanhas/tipos';

/** Opção de Operação (Lista) com quantas empresas estão prontas (Lista limpa). */
export interface ListaComProntas extends OpcaoLista {
  prontas: number;
}

export interface DadosCampanhas {
  listas: ListaComProntas[];
  modelos: OpcaoModelo[];
  campanhas: CampanhaGuardada[];
  usoKapsoMes: UsoKapsoMes | null;
  limitePorDia: number;
}

export interface AquecimentoCarregado {
  resumo: ResumoAquecimento | null;
}

export interface ResultadoDisparo {
  quantidade: number;
  primeiroDia: string;
  campanhaId?: string;
}
