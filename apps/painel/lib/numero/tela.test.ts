import { describe, expect, it } from 'vitest';
import { checklistVazio } from '../protecoes/perfil';
import type { LinhaRelatorioDiario } from '../protecoes/relatorio-diario';
import { avaliarUsoKapsoMes } from '../protecoes/uso-kapso';
import {
  DESCRICAO_NUMERO,
  alternarItemPerfil,
  contarItensMarcados,
  faixasDegrau,
  janelaDoDiaEmBrasilia,
  limiteDoDiaAtual,
  medidor24h,
  medidorHoje,
  medidorMes,
  reverterItemSeAinda,
  seloQualidade,
  ultimosDias,
} from './tela';

describe('descrição do Número', () => {
  it('explica a pausa pela qualidade e é a mesma no bloco Qualidade', () => {
    expect(DESCRICAO_NUMERO).toBe(
      'Qualidade amarela pausa as campanhas sozinha; vermelha para tudo até você agir. O painel confere a qualidade ao abrir esta aba e antes de cada envio.',
    );
  });
});

describe('selo de qualidade', () => {
  it('usa os textos e tons do desenho', () => {
    expect(seloQualidade('verde')).toEqual({ texto: 'Qualidade boa', tom: 'sucesso' });
    expect(seloQualidade('amarela')).toEqual({ texto: 'Qualidade média', tom: 'aviso' });
    expect(seloQualidade('vermelha')).toEqual({ texto: 'Qualidade baixa', tom: 'perigo' });
    expect(seloQualidade('desconhecida')).toEqual({ texto: 'Sem medição', tom: 'neutro' });
    expect(seloQualidade(null)).toEqual({ texto: 'Sem medição', tom: 'neutro' });
  });
});

describe('medidores', () => {
  it('Hoje usa o Degrau atual e cai para 250 fora do aquecimento', () => {
    expect(limiteDoDiaAtual(60)).toBe(60);
    expect(limiteDoDiaAtual(null)).toBe(250);
    expect(medidorHoje(15, 60)).toEqual({ valor: 15, limite: 60, porcentagem: 25 });
    expect(medidorHoje(98, null)).toEqual({ valor: 98, limite: 250, porcentagem: 39.2 });
  });

  it('Últimas 24 horas usa enviados24h de limite24h', () => {
    expect(medidor24h(98, 250)).toEqual({ valor: 98, limite: 250, porcentagem: 39.2 });
  });

  it('Plano do mês usa as mensagens faturáveis de 2.000 e mostra ausência quando não lido', () => {
    const uso = avaliarUsoKapsoMes({ mensagensFaturaveis: 400 });
    expect(medidorMes(uso)).toEqual({ valor: 400, limite: 2000, porcentagem: 20 });
    expect(medidorMes(null)).toEqual({ valor: null, limite: 2000, porcentagem: null });
  });
});

describe('stepper de Degraus', () => {
  it('marca os menores como Feito, o atual como Agora e os maiores como Próximo', () => {
    const faixas = faixasDegrau(120);
    expect(faixas.map((faixa) => [faixa.valor, faixa.rotulo, faixa.dataState])).toEqual([
      [30, 'Feito', 'done'],
      [60, 'Feito', 'done'],
      [120, 'Agora', 'current'],
      [250, 'Próximo', 'todo'],
    ]);
    expect(faixas.map((faixa) => faixa.indice)).toEqual([1, 2, 3, 4]);
  });

  it('fora do aquecimento mostra o Degrau alcançado (250) como Agora e os menores como Feito', () => {
    expect(faixasDegrau(null).map((faixa) => [faixa.valor, faixa.rotulo])).toEqual([
      [30, 'Feito'],
      [60, 'Feito'],
      [120, 'Feito'],
      [250, 'Agora'],
    ]);
  });
});

describe('data de Brasília', () => {
  it('a janela do dia vira às 00h de Brasília (03h UTC), não à meia-noite UTC', () => {
    expect(janelaDoDiaEmBrasilia(new Date('2026-12-28T02:59:59Z'))).toEqual({
      hoje: '2026-12-27',
      inicio: '2026-12-27T00:00:00-03:00',
      fim: '2026-12-28T00:00:00-03:00',
    });
    expect(janelaDoDiaEmBrasilia(new Date('2026-12-28T03:00:00Z'))).toEqual({
      hoje: '2026-12-28',
      inicio: '2026-12-28T00:00:00-03:00',
      fim: '2026-12-29T00:00:00-03:00',
    });
  });
});

describe('Últimos dias', () => {
  const linha = (
    data: string,
    entregues: number,
    lidas = 0,
    respostas = 0,
    saidas = 0,
  ): LinhaRelatorioDiario => ({
    data,
    entregues,
    lidas,
    respostas,
    saidas,
    qualidade: 'verde',
  });

  it('traz Hoje primeiro e os últimos quatro dias com movimento, do mais recente ao mais antigo', () => {
    const relatorio = [
      linha('2026-12-22', 10, 8, 2),
      linha('2026-12-21', 115, 76, 12),
      linha('2026-12-20', 0, 0, 0),
      linha('2026-12-19', 57, 40, 8),
      linha('2026-12-18', 28, 19, 4),
      linha('2026-12-17', 29, 19, 4),
      linha('2026-12-16', 31, 20, 5),
    ];
    expect(ultimosDias(relatorio, '2026-12-22')).toEqual([
      { rotulo: 'Hoje', entregues: 10, lidas: 8, respostas: 2 },
      { rotulo: '21/12', entregues: 115, lidas: 76, respostas: 12 },
      { rotulo: '19/12', entregues: 57, lidas: 40, respostas: 8 },
      { rotulo: '18/12', entregues: 28, lidas: 19, respostas: 4 },
      { rotulo: '17/12', entregues: 29, lidas: 19, respostas: 4 },
    ]);
  });

  it('sem a linha de hoje mostra valores ausentes, nunca zero', () => {
    expect(ultimosDias([linha('2026-12-21', 5)], '2026-12-22')).toEqual([
      { rotulo: 'Hoje', entregues: null, lidas: null, respostas: null },
      { rotulo: '21/12', entregues: 5, lidas: 0, respostas: 0 },
    ]);
  });
});

describe('checklist do perfil', () => {
  it('dois cliques seguidos em itens diferentes mantêm os dois marcados', () => {
    let perfil = checklistVazio();
    perfil = alternarItemPerfil(perfil, 'logo');
    perfil = alternarItemPerfil(perfil, 'site');
    expect(perfil).toEqual({ ...checklistVazio(), logo: true, site: true });
    expect(contarItensMarcados(perfil)).toBe(2);
  });

  it('reverter um clique falho não apaga o clique seguinte em outro item', () => {
    let perfil = alternarItemPerfil(checklistVazio(), 'logo');
    perfil = alternarItemPerfil(perfil, 'site');
    const aposFalhaDoLogo = reverterItemSeAinda(perfil, 'logo', true, false);
    expect(aposFalhaDoLogo).toEqual({ ...checklistVazio(), logo: false, site: true });
  });

  it('não reverte um item que já foi clicado de novo depois', () => {
    let perfil = alternarItemPerfil(checklistVazio(), 'site');
    perfil = alternarItemPerfil(perfil, 'site');
    expect(reverterItemSeAinda(perfil, 'site', true, false)).toEqual(checklistVazio());
  });
});
