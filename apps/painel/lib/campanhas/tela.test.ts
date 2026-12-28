import { describe, expect, it } from 'vitest';
import {
  APARENCIA_STATUS_DISPARO,
  AVISO_PAUSA_PADRAO,
  descricaoDoDisparo,
  faixaDeDias,
  mensagensRestantes,
  textoCancelamento,
  textoConfirmacaoRetomada,
  textoSucessoDisparo,
} from './tela';
import type { CampanhaGuardada } from './tipos';

function campanha(extra: Partial<CampanhaGuardada> = {}): CampanhaGuardada {
  return {
    id: 'c1',
    nome: 'Padarias',
    listaId: 'l1',
    modeloId: 'm1',
    nomeModelo: 'Tabela',
    mensagem: 'Tabela de dezembro',
    lista: 'Padarias e docerias',
    categoria: 'marketing',
    quantidade: 250,
    dias: 3,
    empresasPorDia: 85,
    baloes: [1],
    status: 'ativa',
    avisoPausa: null,
    criadoEm: '2026-12-20T12:00:00.000Z',
    enviosPorStatus: {},
    enviadas: 139,
    entregues: 132,
    lidas: 95,
    respostas: 17,
    falhas: 4,
    naFila: 0,
    incertos: 0,
    primeiroDia: '2026-12-21',
    ultimoDia: '2026-12-23',
    ...extra,
  };
}

describe('APARENCIA_STATUS_DISPARO', () => {
  it('dá o rótulo da tela nova para cada status', () => {
    expect(APARENCIA_STATUS_DISPARO.ativa.rotulo).toBe('Enviando');
    expect(APARENCIA_STATUS_DISPARO.pausada.rotulo).toBe('Pausado');
    expect(APARENCIA_STATUS_DISPARO.parada.rotulo).toBe('Parado');
    expect(APARENCIA_STATUS_DISPARO.concluida.rotulo).toBe('Concluído');
    expect(APARENCIA_STATUS_DISPARO.cancelada.rotulo).toBe('Cancelado');
  });
});

describe('descricaoDoDisparo', () => {
  it('monta Mensagem, datas em DD/MM e respostas', () => {
    expect(descricaoDoDisparo(campanha())).toBe('Tabela de dezembro, 21/12 a 23/12, 17 respostas');
  });

  it('mostra o motivo da pausa e o singular de resposta', () => {
    const texto = descricaoDoDisparo(
      campanha({
        status: 'pausada',
        avisoPausa: 'A mensagem recebeu bloqueios',
        respostas: 1,
        primeiroDia: '2026-12-22',
        ultimoDia: '2026-12-22',
      }),
    );
    expect(texto).toBe('A mensagem recebeu bloqueios, Tabela de dezembro, 22/12, 1 resposta');
  });

  it('omite datas quando a campanha ainda não tem envios', () => {
    expect(descricaoDoDisparo(campanha({ primeiroDia: null, ultimoDia: null, respostas: 0 }))).toBe(
      'Tabela de dezembro, 0 respostas',
    );
  });

  it('tira o ponto final do motivo da pausa antes da vírgula', () => {
    const texto = descricaoDoDisparo(
      campanha({
        status: 'pausada',
        avisoPausa: 'A mensagem recebeu bloqueios (fictício).',
        primeiroDia: null,
        ultimoDia: null,
        respostas: 0,
      }),
    );
    expect(texto).toBe('A mensagem recebeu bloqueios (fictício), Tabela de dezembro, 0 respostas');
  });
});

describe('faixaDeDias', () => {
  it('usa DD/MM e junta dias diferentes', () => {
    expect(faixaDeDias('2026-12-21', '2026-12-23')).toBe('21/12 a 23/12');
    expect(faixaDeDias('2026-12-21', '2026-12-21')).toBe('21/12');
    expect(faixaDeDias(null, null)).toBe('');
    expect(AVISO_PAUSA_PADRAO).toContain('131048/131049');
  });
});

describe('cancelamento e retomada', () => {
  it('conta as mensagens que não serão enviadas', () => {
    expect(mensagensRestantes(campanha({ quantidade: 120, enviadas: 35 }))).toBe(85);
    expect(textoCancelamento(85)).toBe('85 mensagens não serão enviadas.');
    expect(textoCancelamento(1)).toBe('1 mensagem não será enviada.');
    expect(textoCancelamento(-1)).toBe('0 mensagens não serão enviadas.');
  });

  it('pede confirmação de retomada com o motivo da pausa automática', () => {
    expect(textoConfirmacaoRetomada('A mensagem recebeu bloqueios')).toBe(
      'A mensagem recebeu bloqueios. Se continuar assim, o disparo pausa de novo.',
    );
    expect(textoConfirmacaoRetomada(null)).toBe('Se continuar assim, o disparo pausa de novo.');
  });
});

describe('textoSucessoDisparo', () => {
  it('mostra a quantidade e o primeiro dia em DD/MM', () => {
    expect(textoSucessoDisparo(40, '2026-12-23')).toEqual({
      titulo: '40 mensagens na fila',
      detalhe: 'Começa em 23/12, às 9h.',
    });
    expect(textoSucessoDisparo(1, '2026-12-23').titulo).toBe('1 mensagem na fila');
  });
});
