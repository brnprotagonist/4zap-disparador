import { describe, expect, it, vi } from 'vitest';
import type { Qualidade } from '@4zap/whatsapp';
import {
  aplicarProtecoesDeQualidade,
  acaoParaQualidade,
  ErroQualidadeIndisponivel,
  piorQualidade,
  type CampanhaParaProtecao,
} from './qualidade';

const SANDBOX = { exigirQualidadeNumero: false };
const PRODUCAO = { exigirQualidadeNumero: true };

function campanha(parcial: Partial<CampanhaParaProtecao> = {}): CampanhaParaProtecao {
  return {
    campanhaId: 'campanha-1',
    contaId: 'conta-1',
    nomeModelo: 'promocoes_outubro',
    ...parcial,
  };
}

describe('piorQualidade e acaoParaQualidade', () => {
  it('a pior entre número e modelo decide', () => {
    expect(piorQualidade('verde', 'amarela')).toBe('amarela');
    expect(piorQualidade('amarela', 'verde')).toBe('amarela');
    expect(piorQualidade('verde', 'vermelha')).toBe('vermelha');
    expect(piorQualidade('desconhecida', 'verde')).toBe('verde');
    expect(piorQualidade()).toBe('desconhecida');
  });

  it('amarela pausa, vermelha para, verde/desconhecida não fazem nada', () => {
    expect(acaoParaQualidade('amarela')).toBe('pausar');
    expect(acaoParaQualidade('vermelha')).toBe('parar');
    expect(acaoParaQualidade('verde')).toBe('nada');
    expect(acaoParaQualidade('desconhecida')).toBe('nada');
  });
});

describe('aplicarProtecoesDeQualidade (qualidade simulada)', () => {
  function dependencias(
    qualidadeNumero: Qualidade,
    qualidadeModelo: (nome: string) => Qualidade,
    campanhas: CampanhaParaProtecao[],
  ) {
    return {
      lerQualidadeNumero: vi.fn(async () => qualidadeNumero),
      lerQualidadeModelo: vi.fn(async (nome: string) => qualidadeModelo(nome)),
      listarCampanhas: vi.fn(async () => campanhas),
      aoPausar: vi.fn(async () => undefined),
      aoParar: vi.fn(async () => undefined),
    };
  }

  it('número amarelo pausa a campanha mesmo com modelo verde', async () => {
    const deps = dependencias('amarela', () => 'verde', [campanha()]);
    const resultado = await aplicarProtecoesDeQualidade(deps, PRODUCAO);
    expect(resultado.qualidadeNumero).toBe('amarela');
    expect(resultado.acoes[0]?.acao).toBe('pausar');
    expect(resultado.acoes[0]?.aviso).toContain('amarela');
    expect(deps.aoPausar).toHaveBeenCalledOnce();
    expect(deps.aoParar).not.toHaveBeenCalled();
  });

  it('modelo vermelho para a campanha dele e avisa, sem parar as outras', async () => {
    const deps = dependencias('verde', (nome) => (nome === 'modelo_ruim' ? 'vermelha' : 'verde'), [
      campanha({ campanhaId: 'c-ruim', nomeModelo: 'modelo_ruim' }),
      campanha({ campanhaId: 'c-boa', nomeModelo: 'modelo_bom' }),
    ]);
    const resultado = await aplicarProtecoesDeQualidade(deps, PRODUCAO);
    const paradas = resultado.acoes.filter((a) => a.acao === 'parar');
    expect(paradas).toHaveLength(1);
    expect(paradas[0]?.campanhaId).toBe('c-ruim');
    expect(paradas[0]?.aviso).toContain('vermelha');
    expect(paradas[0]?.aviso).toContain('modelo_ruim');
    expect(deps.aoParar).toHaveBeenCalledOnce();
    expect(deps.aoPausar).not.toHaveBeenCalled();
  });

  it('número vermelho para todas, lendo cada modelo uma única vez', async () => {
    const deps = dependencias('vermelha', () => 'verde', [
      campanha({ campanhaId: 'c1' }),
      campanha({ campanhaId: 'c2' }),
    ]);
    const resultado = await aplicarProtecoesDeQualidade(deps, PRODUCAO);
    expect(resultado.acoes.map((a) => a.acao)).toEqual(['parar', 'parar']);
    expect(deps.lerQualidadeModelo).toHaveBeenCalledOnce();
    expect(deps.aoParar).toHaveBeenCalledTimes(2);
  });

  it('no sandbox, leitura que falha vira desconhecida e não bloqueia', async () => {
    const deps = dependencias('verde', () => 'verde', [campanha()]);
    deps.lerQualidadeNumero = vi.fn(async () => {
      throw new Error('rede fora');
    });
    deps.lerQualidadeModelo = vi.fn(async () => {
      throw new Error('rede fora');
    });
    const resultado = await aplicarProtecoesDeQualidade(deps, SANDBOX);
    expect(resultado.qualidadeNumero).toBe('desconhecida');
    expect(resultado.acoes[0]?.acao).toBe('nada');
    expect(deps.aoPausar).not.toHaveBeenCalled();
    expect(deps.aoParar).not.toHaveBeenCalled();
  });

  it('em produção, sem ler a qualidade do Número, recusa a rodada antes de tudo', async () => {
    const deps = dependencias('verde', () => 'verde', [campanha()]);
    deps.lerQualidadeNumero = vi.fn(async () => {
      throw new Error('rede fora');
    });
    await expect(aplicarProtecoesDeQualidade(deps, PRODUCAO)).rejects.toBeInstanceOf(
      ErroQualidadeIndisponivel,
    );
    expect(deps.listarCampanhas).not.toHaveBeenCalled();
  });

  it('em produção, falha ao ler a qualidade do Modelo bloqueia como a do Número', async () => {
    const deps = dependencias('verde', () => 'verde', [campanha()]);
    deps.lerQualidadeModelo = vi.fn(async () => {
      throw new Error('rede fora');
    });
    const erro = await aplicarProtecoesDeQualidade(deps, PRODUCAO).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroQualidadeIndisponivel);
    expect((erro as Error).message).toContain('modelo');
    expect(deps.aoPausar).not.toHaveBeenCalled();
    expect(deps.aoParar).not.toHaveBeenCalled();
  });

  it('modelo sem qualidade medida (desconhecida) com número verde não bloqueia', async () => {
    const deps = dependencias('verde', () => 'desconhecida', [campanha()]);
    const resultado = await aplicarProtecoesDeQualidade(deps, PRODUCAO);
    expect(resultado.acoes[0]?.acao).toBe('nada');
    expect(deps.aoPausar).not.toHaveBeenCalled();
  });
});
