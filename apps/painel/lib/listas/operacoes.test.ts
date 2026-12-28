import { describe, expect, it } from 'vitest';
import {
  caminhoDisparo,
  deveAbrirBuscaInicial,
  mascararTelefonesNoTexto,
  podeCriarOperacao,
  resumoPlanilha,
  resumoPreviaCsv,
  resumoUniao,
  rotuloBloqueados,
  rotuloEmpresas,
  rotuloProntas,
} from './operacoes.js';

describe('operacoes', () => {
  it('monta o caminho do disparo com a lista codificada', () => {
    expect(caminhoDisparo('lista-1')).toBe('/campanhas?novo=1&lista=lista-1');
    expect(caminhoDisparo('a/b c')).toBe('/campanhas?novo=1&lista=a%2Fb%20c');
  });

  it('pluraliza empresas e bloqueados', () => {
    expect(rotuloEmpresas(0)).toBe('0 empresas');
    expect(rotuloEmpresas(1)).toBe('1 empresa');
    expect(rotuloEmpresas(3)).toBe('3 empresas');
    expect(rotuloBloqueados(0)).toBe('0 bloqueados');
    expect(rotuloBloqueados(1)).toBe('1 bloqueado');
    expect(rotuloBloqueados(2)).toBe('2 bloqueados');
    expect(rotuloProntas(0)).toBe('0 prontas');
    expect(rotuloProntas(1)).toBe('1 pronta');
    expect(rotuloProntas(2)).toBe('2 prontas');
  });

  it('resume a união só com as listas existentes e sem contar id repetido', () => {
    const listas = [
      { id: 'a', quantidadeEmpresas: 4 },
      { id: 'b', quantidadeEmpresas: 0 },
      { id: 'c', quantidadeEmpresas: 2 },
    ];
    expect(resumoUniao(listas, ['a', 'a', 'c', 'sumiu'])).toEqual({
      quantidadeListas: 2,
      totalEmpresas: 6,
      observacao: '2 listas',
      rotuloTotal: '6 empresas',
    });
    expect(resumoUniao(listas, ['b'])).toEqual({
      quantidadeListas: 1,
      totalEmpresas: 0,
      observacao: '1 lista',
      rotuloTotal: '0 empresas',
    });
  });

  it('resume a planilha com aceitas e recusadas', () => {
    expect(resumoPlanilha(3, 0)).toEqual({
      observacao: 'Todas aceitas',
      rotuloTotal: '3 empresas',
    });
    expect(resumoPlanilha(1, 1)).toEqual({
      observacao: '1 recusada',
      rotuloTotal: '1 empresa',
    });
    expect(resumoPlanilha(0, 2)).toEqual({
      observacao: '2 recusadas',
      rotuloTotal: '0 empresas',
    });
  });

  it('resume a prévia do CSV com singular e plural', () => {
    expect(resumoPreviaCsv(3, 1, 2)).toBe('3 linhas: 1 aceita, 2 recusadas.');
    expect(resumoPreviaCsv(1, 1, 0)).toBe('1 linha: 1 aceita, 0 recusadas.');
  });

  it('só cria operação com nome e ao menos uma empresa', () => {
    expect(podeCriarOperacao('', 3)).toBe(false);
    expect(podeCriarOperacao('   ', 3)).toBe(false);
    expect(podeCriarOperacao('Padarias', 0)).toBe(false);
    expect(podeCriarOperacao('Padarias', 1)).toBe(true);
  });

  it('só abre a busca inicial com o recurso e ?buscar=1', () => {
    expect(deveAbrirBuscaInicial(true, '1')).toBe(true);
    expect(deveAbrirBuscaInicial(true, ['0', '1'])).toBe(true);
    expect(deveAbrirBuscaInicial(true, '0')).toBe(false);
    expect(deveAbrirBuscaInicial(true, undefined)).toBe(false);
    expect(deveAbrirBuscaInicial(false, '1')).toBe(false);
    expect(deveAbrirBuscaInicial(false, ['1'])).toBe(false);
  });

  it('mascara telefones no texto sem mexer no CNPJ', () => {
    expect(mascararTelefonesNoTexto('37335118000180,Empresa Fixo,(11) 3000-0000')).toBe(
      '37335118000180,Empresa Fixo,(11) ••••-0000',
    );
    expect(mascararTelefonesNoTexto('11222333000181,Empresa Um,+55 11 98765-4321')).toBe(
      '11222333000181,Empresa Um,(11) 9••••-4321',
    );
    expect(mascararTelefonesNoTexto('11222333000181,Empresa,11987654321')).toBe(
      '11222333000181,Empresa,(11) 9••••-4321',
    );
    expect(mascararTelefonesNoTexto('11222333000181,Empresa,123')).toBe(
      '11222333000181,Empresa,123',
    );
  });
});
