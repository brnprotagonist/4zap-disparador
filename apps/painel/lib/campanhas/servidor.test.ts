import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MENSAGEM_SEM_TRAJETORIA } from '../aquecimento/trajetoria';

const tabelasLidas: string[] = [];
const linhas: Record<string, unknown> = {};

// Cliente administrativo falso: cada `from(tabela)` devolve a linha guardada
// em `linhas[tabela]` no `maybeSingle()` e registra a leitura.
function clienteFalso() {
  return {
    from(tabela: string) {
      tabelasLidas.push(tabela);
      const consulta = {
        select: () => consulta,
        eq: () => consulta,
        maybeSingle: async () => ({ data: linhas[tabela] ?? null, error: null }),
      };
      return consulta;
    },
  };
}

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server-admin', () => ({ createAdminClient: clienteFalso }));
vi.mock('@/lib/listas/lista-limpa', () => ({
  aplicarListaLimpa: vi.fn(),
  celularValido: vi.fn(),
}));
vi.mock('@/lib/listas/servidor', () => ({
  listarListasDaConta: vi.fn(),
  obterTelefonesNaoAceitouContato: vi.fn(),
  obterTelefonesRecentes90Dias: vi.fn(),
}));
const { obterCanalEModo } = vi.hoisted(() => ({
  obterCanalEModo: vi.fn(() => ({ canal: null, modo: 'sandbox' as const })),
}));
vi.mock('@/lib/modelos/canal-servidor', () => ({ obterCanalEModo }));

const { criarCampanha } = await import('./servidor');

const ENTRADA = {
  nome: 'Teste',
  listaId: 'lista-1',
  modeloId: 'modelo-1',
  baloes: [1],
  quantidade: 10,
  dias: 1,
  empresasPorDia: 10,
};

describe('criarCampanha: Número sem trajetória de aquecimento', () => {
  beforeEach(() => {
    vi.stubEnv('KAPSO_MODO', 'sandbox');
    tabelasLidas.length = 0;
    linhas.modelos = {
      id: 'modelo-1',
      nome: 'oferta',
      categoria: 'marketing',
      categoria_aprovada: 'marketing',
      status: 'aprovado',
      simulado: false,
      balao_2: null,
      balao_3: null,
    };
    delete linhas.aquecimento_numero;
    obterCanalEModo.mockClear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('recusa a confirmação mandando responder a pergunta da conexão, também no sandbox', async () => {
    await expect(criarCampanha('conta-1', ENTRADA)).rejects.toThrow(MENSAGEM_SEM_TRAJETORIA);
    expect(MENSAGEM_SEM_TRAJETORIA).toMatch(/pergunta da conexão na aba Número/);
    expect(tabelasLidas).toContain('aquecimento_numero');
    expect(tabelasLidas).not.toContain('lista_empresas');
    expect(tabelasLidas).not.toContain('campanhas');
    expect(obterCanalEModo).not.toHaveBeenCalled();
  });

  it('com trajetória registrada, passa da exigência e segue para a lista', async () => {
    linhas.aquecimento_numero = {
      conta_id: 'conta-1',
      resposta_conexao: 'novo',
      origem: 'novo',
      inicio: '2026-12-01',
      degrau: 30,
      degrau_desde: '2026-12-11',
      parado: false,
      limite_diario: 30,
      avaliado_em: null,
      desceu_em: null,
    };
    const resultado = criarCampanha('conta-1', ENTRADA);
    await expect(resultado).rejects.not.toThrow(MENSAGEM_SEM_TRAJETORIA);
    expect(obterCanalEModo).toHaveBeenCalled();
    expect(tabelasLidas).toContain('lista_empresas');
  });
});
