import { describe, expect, it } from 'vitest';
import {
  avaliarAquecimento,
  avisoDoDegrau,
  detectarNumeroNovo,
  diasSeguidosDeEnvio,
  ETAPAS,
  etapaDoDia,
  iniciarTrajetoria,
  limiteDoDia,
  resumirAquecimento,
  somarDias,
  type EstadoAquecimento,
} from './trajetoria';

// Segunda-feira.
const HOJE = '2026-12-14';

function novo(inicio = HOJE): EstadoAquecimento {
  return iniciarTrajetoria({ origem: 'novo', motivos: [] }, 'novo', inicio);
}

function emDegrau(degrau: EstadoAquecimento['degrau'], desde = '2026-12-11'): EstadoAquecimento {
  const estado = { ...novo('2026-11-30'), degrau, degrauDesde: desde, avaliadoEm: desde };
  return { ...estado, limiteDiario: limiteDoDia(estado, HOJE) };
}

const SEM_ENVIOS = { enviados: 0, respondidos: 0 };

describe('detecção de Número novo pelos três sinais', () => {
  const metaNova = { qualidade: 'desconhecida' as const, limiteEmpresas24h: 250 };

  it('a pessoa diz que é novo: é novo, mesmo com a Meta mostrando uso', () => {
    const deteccao = detectarNumeroNovo({
      respostaConexao: 'novo',
      meta: { qualidade: 'verde', limiteEmpresas24h: 1000 },
      historicoEnvios: 12,
    });
    expect(deteccao.origem).toBe('novo');
  });

  it('a pessoa diz que é usado e a Meta confirma (qualidade medida): é usado', () => {
    const deteccao = detectarNumeroNovo({
      respostaConexao: 'usado',
      meta: { qualidade: 'verde', limiteEmpresas24h: 250 },
      historicoEnvios: 0,
    });
    expect(deteccao.origem).toBe('usado');
    expect(deteccao.motivos).toContain('A Meta já mediu a qualidade deste Número.');
  });

  it('a pessoa diz que é usado e a Meta mostra limite acima de 250: é usado', () => {
    const deteccao = detectarNumeroNovo({
      respostaConexao: 'usado',
      meta: { qualidade: 'desconhecida', limiteEmpresas24h: 1000 },
      historicoEnvios: null,
    });
    expect(deteccao.origem).toBe('usado');
  });

  it('a pessoa diz que é usado e o histórico de envios confirma: é usado', () => {
    const deteccao = detectarNumeroNovo({
      respostaConexao: 'usado',
      meta: metaNova,
      historicoEnvios: 40,
    });
    expect(deteccao.origem).toBe('usado');
  });

  it('a pessoa diz que é usado sem confirmação da Meta nem do histórico: segue como novo', () => {
    expect(
      detectarNumeroNovo({ respostaConexao: 'usado', meta: metaNova, historicoEnvios: 0 }).origem,
    ).toBe('novo');
    expect(
      detectarNumeroNovo({ respostaConexao: 'usado', meta: null, historicoEnvios: null }).origem,
    ).toBe('novo');
  });
});

describe('os 14 dias da tabela da spec', () => {
  it('cada dia cai na etapa da tabela', () => {
    const etapas = [0, 1, 6, 7, 8, 9, 10, 14, 30].map((dia) => etapaDoDia(dia).id);
    expect(etapas).toEqual([
      'preparacao',
      'uso_humano',
      'uso_humano',
      'conexao',
      'primeiro_disparo',
      'primeiro_disparo',
      'degraus',
      'degraus',
      'degraus',
    ]);
  });

  it('Número novo: nada sai até o dia 8; 50 clientes atuais nos dias 8 e 9; 30 no dia 10', () => {
    const estado = novo();
    const limites = [0, 3, 7, 8, 9, 10].map((dia) => limiteDoDia(estado, somarDias(HOJE, dia)));
    expect(limites).toEqual([0, 0, 0, 50, 50, 30]);
  });

  it('mostra a etapa e o que fazer hoje', () => {
    const resumo = resumirAquecimento(novo(), somarDias(HOJE, 2));
    expect(resumo.dia).toBe(2);
    expect(resumo.etapa.titulo).toBe('Uso humano');
    expect(resumo.oQueFazerHoje).toMatch(/10 a 20 minutos por dia/);
    expect(resumo.limiteDiario).toBe(0);
  });

  it('a tabela não tem "maturadores" nem robôs', () => {
    for (const etapa of ETAPAS) expect(etapa.oQueFazer).not.toMatch(/maturador|robô|chip próprio/i);
  });
});

describe('Número já usado', () => {
  it('pula para o dia 8 com um lote de teste de 30 empresas', () => {
    const estado = iniciarTrajetoria({ origem: 'usado', motivos: [] }, 'usado', HOJE);
    expect(estado.inicio).toBe(somarDias(HOJE, -8));
    expect(estado.limiteDiario).toBe(30);
    const resumo = resumirAquecimento(estado, HOJE);
    expect(resumo.dia).toBe(8);
    expect(resumo.etapa.id).toBe('primeiro_disparo');
    expect(resumo.oQueFazerHoje).toMatch(/lote de teste de 30 empresas/);
    expect(limiteDoDia(estado, somarDias(HOJE, 2))).toBe(30);
  });
});

describe('Degraus 30 → 60 → 120 → 250', () => {
  it('sobe com qualidade verde e mais de 10% de respostas', () => {
    const { estado, mudanca } = avaliarAquecimento({
      estado: emDegrau(30),
      hoje: HOJE,
      qualidade: 'verde',
      desempenho: { enviados: 30, respondidos: 4 },
    });
    expect(mudanca).toBe('subiu');
    expect(estado.degrau).toBe(60);
    expect(estado.limiteDiario).toBe(60);
  });

  it('não sobe com exatamente 10% de respostas, sem envios ou sem qualidade verde', () => {
    for (const entrada of [
      { qualidade: 'verde' as const, desempenho: { enviados: 30, respondidos: 3 } },
      { qualidade: 'verde' as const, desempenho: SEM_ENVIOS },
      { qualidade: 'desconhecida' as const, desempenho: { enviados: 30, respondidos: 10 } },
    ]) {
      const { estado } = avaliarAquecimento({ estado: emDegrau(30), hoje: HOJE, ...entrada });
      expect(estado.limiteDiario).toBe(30);
    }
  });

  it('sobe no máximo um Degrau por dia e para em 250', () => {
    const desempenho = { enviados: 100, respondidos: 20 };
    const primeira = avaliarAquecimento({
      estado: emDegrau(60),
      hoje: HOJE,
      qualidade: 'verde',
      desempenho,
    });
    const segunda = avaliarAquecimento({
      estado: primeira.estado,
      hoje: HOJE,
      qualidade: 'verde',
      desempenho,
    });
    expect(segunda.estado.degrau).toBe(120);
    const topo = avaliarAquecimento({
      estado: emDegrau(250),
      hoje: HOJE,
      qualidade: 'verde',
      desempenho,
    });
    expect(topo.estado.limiteDiario).toBe(250);
    expect(topo.mudanca).toBe('nenhuma');
  });

  it('volta um Degrau com amarela, uma vez por dia', () => {
    const primeira = avaliarAquecimento({
      estado: emDegrau(120),
      hoje: HOJE,
      qualidade: 'amarela',
      desempenho: SEM_ENVIOS,
    });
    expect(primeira.mudanca).toBe('desceu');
    expect(primeira.estado.limiteDiario).toBe(60);
    const segunda = avaliarAquecimento({
      estado: primeira.estado,
      hoje: HOJE,
      qualidade: 'amarela',
      desempenho: SEM_ENVIOS,
    });
    expect(segunda.estado.limiteDiario).toBe(60);
  });

  it('amarela depois de subir no mesmo dia desce de novo', () => {
    const subiu = avaliarAquecimento({
      estado: emDegrau(60),
      hoje: HOJE,
      qualidade: 'verde',
      desempenho: { enviados: 60, respondidos: 10 },
    });
    const desceu = avaliarAquecimento({
      estado: subiu.estado,
      hoje: HOJE,
      qualidade: 'amarela',
      desempenho: SEM_ENVIOS,
    });
    expect(desceu.estado.limiteDiario).toBe(60);
  });

  it('para tudo com vermelha e, fora dela, recomeça no primeiro Degrau', () => {
    const parou = avaliarAquecimento({
      estado: emDegrau(250),
      hoje: HOJE,
      qualidade: 'vermelha',
      desempenho: SEM_ENVIOS,
    });
    expect(parou.mudanca).toBe('parou');
    expect(parou.estado.limiteDiario).toBe(0);
    expect(resumirAquecimento(parou.estado, HOJE).oQueFazerHoje).toMatch(/tudo parado/);

    const amanha = somarDias(HOJE, 1);
    const retomou = avaliarAquecimento({
      estado: parou.estado,
      hoje: amanha,
      qualidade: 'verde',
      desempenho: { enviados: 100, respondidos: 50 },
    });
    expect(retomou.mudanca).toBe('retomou');
    expect(retomou.estado.limiteDiario).toBe(30);
  });

  it('parado, amarela e desconhecida mantêm a parada com limite 0; só verde sai', () => {
    const parado = avaliarAquecimento({
      estado: emDegrau(250),
      hoje: HOJE,
      qualidade: 'vermelha',
      desempenho: SEM_ENVIOS,
    }).estado;
    const amanha = somarDias(HOJE, 1);

    for (const qualidade of ['amarela', 'desconhecida'] as const) {
      const r = avaliarAquecimento({
        estado: parado,
        hoje: amanha,
        qualidade,
        desempenho: SEM_ENVIOS,
      });
      expect(r.estado.parado).toBe(true);
      expect(r.estado.limiteDiario).toBe(0);
      expect(r.mudanca).toBe('nenhuma');
    }

    const verde = avaliarAquecimento({
      estado: parado,
      hoje: amanha,
      qualidade: 'verde',
      desempenho: SEM_ENVIOS,
    });
    expect(verde.mudanca).toBe('retomou');
    expect(verde.estado.parado).toBe(false);
    expect(verde.estado.limiteDiario).toBe(30);
  });

  it('vermelha também para o primeiro disparo', () => {
    const { estado } = avaliarAquecimento({
      estado: novo(somarDias(HOJE, -8)),
      hoje: HOJE,
      qualidade: 'vermelha',
      desempenho: SEM_ENVIOS,
    });
    expect(estado.limiteDiario).toBe(0);
  });
});

describe('dias seguidos de envio', () => {
  it('conta dias úteis seguidos; o fim de semana não quebra a sequência', () => {
    // Qui 10, sex 11 e seg 14.
    expect(diasSeguidosDeEnvio(['2026-12-10', '2026-12-11', '2026-12-14'], HOJE)).toBe(3);
  });

  it('hoje sem envio ainda não quebra; um dia útil sem envio quebra', () => {
    expect(diasSeguidosDeEnvio(['2026-12-10', '2026-12-11'], HOJE)).toBe(2);
    expect(diasSeguidosDeEnvio(['2026-12-09', '2026-12-11'], HOJE)).toBe(1);
    expect(diasSeguidosDeEnvio([], HOJE)).toBe(0);
  });
});

describe('aviso do Degrau na tela de Campanhas', () => {
  it('avisa quando o Ritmo passa do limite de hoje', () => {
    const resumo = resumirAquecimento(emDegrau(60), HOJE);
    expect(avisoDoDegrau(40, resumo)).toBeNull();
    expect(avisoDoDegrau(125, resumo)).toMatch(/no máximo 60 empresas por dia/);
  });

  it('avisa antes do primeiro disparo, com vermelha e sem trajetória', () => {
    expect(avisoDoDegrau(10, resumirAquecimento(novo(), HOJE))).toMatch(/nenhuma empresa sai/);
    const parado = { ...emDegrau(120), parado: true };
    expect(avisoDoDegrau(10, resumirAquecimento(parado, HOJE))).toMatch(/vermelha/);
    expect(avisoDoDegrau(10, null)).toMatch(/pergunta da conexão/);
  });
});
