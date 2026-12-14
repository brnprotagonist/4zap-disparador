import type { CategoriaModelo, StatusModelo } from '@4zap/whatsapp';

/** Modelo guardado no banco, como a API devolve ao painel. */
export interface ModeloGuardado {
  id: string;
  nome: string;
  categoria: 'marketing' | 'utilidade';
  categoriaAprovada: CategoriaModelo | null;
  status: StatusModelo;
  simulado: boolean;
  imagemUrl: string;
  legenda: string;
  balao2: string | null;
  balao3: string | null;
  criadoEm: string;
}
