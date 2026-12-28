import { describe, expect, it, vi } from 'vitest';
import { criarCanalKapso, type ConfiguracaoKapso, type FuncaoFetch } from '@4zap/whatsapp';

vi.mock('server-only', () => ({}));

const { montarCanalEModo } = await import('./canal-servidor');

const AMBIENTE_PRODUCAO = {
  KAPSO_API_KEY: 'chave-de-teste',
  KAPSO_PHONE_NUMBER_ID: 'telefone-de-teste',
  KAPSO_WABA_ID: 'waba-de-teste',
  KAPSO_MODO: 'producao',
};

const MODELO = {
  nome: 'oferta_teste',
  categoria: 'marketing' as const,
  idioma: 'pt_BR',
  corpo: 'Olá {{1}}',
};

function fabricaComFetchEspiao() {
  const buscar = vi.fn<FuncaoFetch>(
    async () =>
      new Response(JSON.stringify({ id: 'modelo-1', status: 'PENDING' }), { status: 200 }),
  );
  const criar = (configuracao: ConfiguracaoKapso) =>
    criarCanalKapso({
      ...configuracao,
      idNumeroTelefone: 'telefone-de-teste',
      idContaWhatsApp: 'waba-de-teste',
      buscar,
    });
  return { buscar, criar };
}

describe('montarCanalEModo', () => {
  it('sem KAPSO_MODO lança erro de configuração', () => {
    const { criar } = fabricaComFetchEspiao();
    const { KAPSO_MODO, ...semModo } = AMBIENTE_PRODUCAO;
    void KAPSO_MODO;
    expect(() => montarCanalEModo(semModo, criar)).toThrow(/KAPSO_MODO/);
  });

  it('sandbox não monta canal: a criação é simulada', () => {
    const { criar } = fabricaComFetchEspiao();
    const { canal, modo } = montarCanalEModo({ KAPSO_MODO: 'sandbox' }, criar);
    expect(modo).toBe('sandbox');
    expect(canal).toBeNull();
  });

  it('producao sem KAPSO_CRIAR_MODELO_REAL recusa criarModelo antes da rede', async () => {
    const { buscar, criar } = fabricaComFetchEspiao();
    const { canal, modo } = montarCanalEModo(AMBIENTE_PRODUCAO, criar);
    expect(modo).toBe('producao');
    await expect(canal?.criarModelo(MODELO)).rejects.toThrow(
      'A criação de mensagens reais ainda não está liberada nesta conta.',
    );
    expect(buscar).not.toHaveBeenCalled();
  });

  it('producao com valor diferente de "autorizado" também recusa', async () => {
    const { buscar, criar } = fabricaComFetchEspiao();
    const { canal } = montarCanalEModo(
      { ...AMBIENTE_PRODUCAO, KAPSO_CRIAR_MODELO_REAL: 'sim' },
      criar,
    );
    await expect(canal?.criarModelo(MODELO)).rejects.toThrow(
      'A criação de mensagens reais ainda não está liberada nesta conta.',
    );
    expect(buscar).not.toHaveBeenCalled();
  });

  it('producao com KAPSO_CRIAR_MODELO_REAL=autorizado cria de verdade', async () => {
    const { buscar, criar } = fabricaComFetchEspiao();
    const { canal } = montarCanalEModo(
      { ...AMBIENTE_PRODUCAO, KAPSO_CRIAR_MODELO_REAL: 'autorizado' },
      criar,
    );
    await expect(canal?.criarModelo(MODELO)).resolves.toEqual({
      id: 'modelo-1',
      status: 'pendente',
    });
    expect(buscar).toHaveBeenCalledOnce();
  });
});
