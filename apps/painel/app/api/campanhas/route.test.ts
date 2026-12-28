import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getUsuarioAtual = vi.fn();
const obterContaIdDoUsuario = vi.fn();
const criarCampanha = vi.fn();
const lerLimitePorDiaDaConta = vi.fn();
const lerUsoKapsoMes = vi.fn();
const listarCampanhasDaConta = vi.fn();
const listarOpcoesDaCampanha = vi.fn();
const obterCanalEModo = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({ getUsuarioAtual }));
vi.mock('@/lib/conta/acesso', () => ({
  MENSAGEM_CONTA_BLOQUEADA: 'Esta conta está bloqueada. Fale com o suporte.',
}));
vi.mock('@/lib/listas/servidor', () => ({ obterContaIdDoUsuario }));
vi.mock('@/lib/modelos/canal-servidor', () => ({ obterCanalEModo }));
vi.mock('@/lib/campanhas/servidor', () => ({
  criarCampanha,
  lerLimitePorDiaDaConta,
  lerUsoKapsoMes,
  listarCampanhasDaConta,
  listarOpcoesDaCampanha,
}));
// O alias `@/` não é resolvido fora de mocks no Vitest da raiz; os módulos
// puros entram pelo caminho relativo real.
vi.mock('@/lib/campanhas/custo', async () => await import('../../../lib/campanhas/custo'));
vi.mock('@/lib/campanhas/validacao', async () => await import('../../../lib/campanhas/validacao'));

const { GET, POST } = await import('./route');

const AGORA = new Date('2026-12-14T15:00:00.000Z');

const BASE = {
  nome: 'Padarias',
  listaId: 'l1',
  modeloId: 'm1',
  baloes: [1],
  quantidade: 10,
  dias: 2,
  empresasPorDia: 5,
};

function pedido(corpo: unknown): Request {
  return new Request('http://x/api/campanhas', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(AGORA);
  getUsuarioAtual.mockResolvedValue({ id: 'u1' });
  obterContaIdDoUsuario.mockResolvedValue({ situacao: 'ok', contaId: 'c1' });
  obterCanalEModo.mockReturnValue({ canal: null, modo: 'sandbox' });
  listarOpcoesDaCampanha.mockResolvedValue({ listas: [], modelos: [] });
  listarCampanhasDaConta.mockResolvedValue([]);
  lerLimitePorDiaDaConta.mockResolvedValue(120);
  criarCampanha.mockResolvedValue({
    id: 'campanha-1',
    nome: 'Padarias',
    quantidade: 10,
    categoria: 'marketing',
    baloes: [1],
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('GET /api/campanhas', () => {
  it('devolve listas, modelos, campanhas, uso da Kapso e limitePorDia', async () => {
    const campanha = {
      id: 'campanha-1',
      nome: 'Padarias',
      listaId: 'l1',
      modeloId: 'm1',
      nomeModelo: 'Tabela de dezembro',
      mensagem: 'Tabela de dezembro',
      lista: 'Padarias SP',
      categoria: 'marketing' as const,
      quantidade: 10,
      dias: 2,
      empresasPorDia: 5,
      baloes: [1],
      status: 'ativa' as const,
      avisoPausa: null,
      criadoEm: '2026-12-14T12:00:00.000Z',
      enviosPorStatus: { na_fila: 10 },
      enviadas: 0,
      entregues: 0,
      lidas: 0,
      respostas: 0,
      falhas: 0,
      naFila: 10,
      incertos: 0,
      primeiroDia: '2026-12-14',
      ultimoDia: '2026-12-15',
    };
    listarOpcoesDaCampanha.mockResolvedValue({
      listas: [{ id: 'l1', nome: 'Padarias SP', quantidadeEmpresas: 10 }],
      modelos: [{ id: 'm1', nome: 'Tabela de dezembro' }],
    });
    listarCampanhasDaConta.mockResolvedValue([campanha]);

    const resposta = await GET();
    const corpo = (await resposta.json()) as Record<string, unknown>;

    expect(resposta.status).toBe(200);
    expect(listarOpcoesDaCampanha).toHaveBeenCalledWith('c1');
    expect(listarCampanhasDaConta).toHaveBeenCalledWith('c1');
    expect(lerLimitePorDiaDaConta).toHaveBeenCalledWith('c1');
    expect(corpo).toEqual({
      listas: [{ id: 'l1', nome: 'Padarias SP', quantidadeEmpresas: 10 }],
      modelos: [{ id: 'm1', nome: 'Tabela de dezembro' }],
      campanhas: [campanha],
      usoKapsoMes: { mensagensFaturaveis: 0, limite: 2000, simulado: true },
      limitePorDia: 120,
    });
  });

  it('em produção lê o uso da Kapso pelo canal', async () => {
    const canal = { lerUsoMes: vi.fn() };
    obterCanalEModo.mockReturnValue({ canal, modo: 'producao' });
    lerUsoKapsoMes.mockResolvedValue({ mensagensFaturaveis: 42, limite: 2000, simulado: false });

    const resposta = await GET();
    const corpo = (await resposta.json()) as { usoKapsoMes: unknown };

    expect(resposta.status).toBe(200);
    expect(lerUsoKapsoMes).toHaveBeenCalledWith(canal);
    expect(corpo.usoKapsoMes).toEqual({ mensagensFaturaveis: 42, limite: 2000, simulado: false });
  });

  it('se a listagem falha responde 502 com a mensagem', async () => {
    listarCampanhasDaConta.mockRejectedValue(new Error('banco fora'));

    const resposta = await GET();
    const corpo = (await resposta.json()) as { erros: string[] };

    expect(resposta.status).toBe(502);
    expect(corpo.erros).toEqual(['banco fora']);
  });
});

describe('POST /api/campanhas', () => {
  it('inicioEm hoje é aceito e repassa o mesmo agora para validação e criação', async () => {
    const resposta = await POST(pedido({ ...BASE, inicioEm: '2026-12-14' }));
    const corpo = (await resposta.json()) as {
      campanha: { id: string };
      custoPrevisto: { totalCentavos: number };
    };

    expect(resposta.status).toBe(201);
    expect(corpo.campanha).toMatchObject({ id: 'campanha-1' });
    expect(corpo.custoPrevisto).toMatchObject({
      categoria: 'marketing',
      totalCentavos: 320,
      mensagensPrevistas: 10,
    });
    expect(criarCampanha).toHaveBeenCalledTimes(1);
    const [contaId, entrada, agora] = criarCampanha.mock.calls[0] as [
      string,
      Record<string, unknown>,
      Date,
    ];
    expect(contaId).toBe('c1');
    expect(entrada).toMatchObject({ ...BASE, inicioEm: '2026-12-14' });
    expect(agora.getTime()).toBe(AGORA.getTime());
  });

  it('inicioEm futuro é aceito e repassa o mesmo agora', async () => {
    const resposta = await POST(pedido({ ...BASE, inicioEm: '2026-12-16' }));

    expect(resposta.status).toBe(201);
    const [, entrada, agora] = criarCampanha.mock.calls[0] as [
      string,
      Record<string, unknown>,
      Date,
    ];
    expect(entrada).toMatchObject({ inicioEm: '2026-12-16' });
    expect(agora.getTime()).toBe(AGORA.getTime());
  });

  it('sem inicioEm (ou null) é aceito e o campo não vai para a criação', async () => {
    const semCampo = await POST(pedido(BASE));
    expect(semCampo.status).toBe(201);
    let entrada = criarCampanha.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(entrada).not.toHaveProperty('inicioEm');

    criarCampanha.mockClear();
    const comNull = await POST(pedido({ ...BASE, inicioEm: null }));
    expect(comNull.status).toBe(201);
    entrada = criarCampanha.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(entrada).not.toHaveProperty('inicioEm');
  });

  it.each([
    ['passado', '2026-12-13', /não pode estar no passado/],
    ['formato inválido', '14/12/2026', /AAAA-MM-DD/],
    ['data inexistente', '2026-02-30', /AAAA-MM-DD/],
    ['mais de 60 dias à frente', '2027-02-13', /no máximo 60 dias à frente/],
    ['tipo inválido', 20261214, /AAAA-MM-DD/],
  ])('inicioEm %s responde 422 sem criar campanha', async (_caso, inicioEm, padrao) => {
    const resposta = await POST(pedido({ ...BASE, inicioEm }));
    const corpo = (await resposta.json()) as { erros: string[] };

    expect(resposta.status).toBe(422);
    expect(corpo.erros.some((erro) => padrao.test(erro))).toBe(true);
    expect(criarCampanha).not.toHaveBeenCalled();
  });

  it('inicioEm exatamente 60 dias à frente é aceito', async () => {
    const resposta = await POST(pedido({ ...BASE, inicioEm: '2027-02-12' }));

    expect(resposta.status).toBe(201);
    expect(criarCampanha).toHaveBeenCalledTimes(1);
  });
});
