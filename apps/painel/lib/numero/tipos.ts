/** Dados da aba Número (CONTEXT.md: Número, Qualidade). */

import type { ModoCanal, Qualidade } from '@4zap/whatsapp';
import type { ResumoAquecimento } from '../aquecimento/trajetoria';
import type { ChecklistPerfil } from '../protecoes/perfil';
import type { LinhaRelatorioDiario } from '../protecoes/relatorio-diario';
import type { AvaliacaoUsoKapso } from '../protecoes/uso-kapso';

export interface CampanhaComAviso {
  id: string;
  nome: string;
  status: string;
  aviso: string | null;
}

export interface DadosNumero {
  /** `null` quando o canal não está configurado. */
  modo: ModoCanal | null;
  /** Avisos de leitura (canal fora, sandbox) que não derrubam a aba. */
  avisos: string[];
  qualidadeNumero: Qualidade | null;
  limiteTier: string | null;
  /** Envios que saíram no dia corrente de Brasília. */
  enviadosHoje: number;
  enviados24h: number;
  limite24h: number;
  uso: AvaliacaoUsoKapso | null;
  perfil: ChecklistPerfil;
  relatorio: LinhaRelatorioDiario[];
  campanhasComAviso: CampanhaComAviso[];
  aquecimento: DadosAquecimento;
}

/** Trajetória de aquecimento e os três sinais do Número. */
export interface DadosAquecimento {
  /** `null` enquanto a pergunta da conexão não foi respondida. */
  resumo: ResumoAquecimento | null;
  sinais: {
    /** Empresas por dia que a fila libera hoje (Degrau e limite da Meta). */
    limiteDiario: number;
    diasSeguidosDeEnvio: number | null;
    qualidade: Qualidade | null;
  };
}
