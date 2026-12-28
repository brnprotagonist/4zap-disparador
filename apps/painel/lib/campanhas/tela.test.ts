import { describe, expect, it } from 'vitest';
import {
  APARENCIA_STATUS_DISPARO,
  AVISO_PAUSA_PADRAO,
  acoesDoDisparo,
  aparenciaDoDisparo,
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

describe('aparenciaDoDisparo', () => {
  // 28/12/2026, 12h em Brasília (15h UTC).
  const AGORA = new Date('2026-12-28T15:00:00.000Z');

  it('mostra Agendado quando ativa, nada enviado e o primeiro dia está no futuro', () => {
    expect(
      aparenciaDoDisparo(
        campanha({
          status: 'ativa',
          enviadas: 0,
          primeiroDia: '2027-01-04',
          ultimoDia: '2027-01-05',
        }),
        AGORA,
      ),
    ).toEqual({ rotulo: 'Agendado', tom: 'info' });
  });

  it('mostra Enviando quando o primeiro dia é hoje', () => {
    expect(
      aparenciaDoDisparo(
        campanha({ status: 'ativa', enviadas: 0, primeiroDia: '2026-12-28' }),
        AGORA,
      ).rotulo,
    ).toBe('Enviando');
  });

  it('mostra Enviando quando o primeiro dia é no futuro mas algo já foi enviado', () => {
    expect(
      aparenciaDoDisparo(
        campanha({ status: 'ativa', enviadas: 1, primeiroDia: '2026-12-29' }),
        AGORA,
      ).rotulo,
    ).toBe('Enviando');
  });

  it('compara o primeiro dia pelo dia em Brasília', () => {
    // 02h UTC do dia 29 ainda é 23h do dia 28 em Brasília: 29/12 é futuro.
    const agora = new Date('2026-12-29T02:00:00.000Z');
    expect(
      aparenciaDoDisparo(
        campanha({ status: 'ativa', enviadas: 0, primeiroDia: '2026-12-29' }),
        agora,
      ).rotulo,
    ).toBe('Agendado');
  });

  it('mostra Concluído e mantém os demais rótulos pelo status', () => {
    expect(
      aparenciaDoDisparo(
        campanha({ status: 'concluida', enviadas: 5, primeiroDia: '2026-12-21' }),
        AGORA,
      ).rotulo,
    ).toBe('Concluído');
    expect(
      aparenciaDoDisparo(
        campanha({ status: 'pausada', enviadas: 0, primeiroDia: '2027-01-04' }),
        AGORA,
      ).rotulo,
    ).toBe('Pausado');
  });
});

describe('acoesDoDisparo', () => {
  it('não oferece ação para Disparo concluído nem cancelado', () => {
    expect(acoesDoDisparo('concluida')).toEqual({ pausar: false, retomar: false, cancelar: false });
    expect(acoesDoDisparo('cancelada')).toEqual({ pausar: false, retomar: false, cancelar: false });
  });

  it('oferece Pausar e Cancelar para Disparo ativo', () => {
    expect(acoesDoDisparo('ativa')).toEqual({ pausar: true, retomar: false, cancelar: true });
  });

  it('oferece Retomar e Cancelar para Disparo pausado ou parado', () => {
    expect(acoesDoDisparo('pausada')).toEqual({ pausar: false, retomar: true, cancelar: true });
    expect(acoesDoDisparo('parada')).toEqual({ pausar: false, retomar: true, cancelar: true });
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
