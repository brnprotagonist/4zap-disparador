import { describe, expect, it } from 'vitest';
import {
  aplicarListaLimpa,
  type ContextoListaLimpa,
  type EmpresaParaListaLimpa,
} from './lista-limpa.js';

const CONTEXTO_VAZIO: ContextoListaLimpa = {
  telefonesRecentes90Dias: new Set<string>(),
  naoAceitouContato: new Set<string>(),
};

function empresa(
  cnpj: string,
  celular: string,
  extra: Partial<EmpresaParaListaLimpa> = {},
): EmpresaParaListaLimpa {
  return {
    cnpj,
    razaoSocial: `Empresa ${cnpj}`,
    celular,
    situacaoCodigo: 'ACTIVE',
    situacao: 'ativa',
    ehMei: false,
    ...extra,
  };
}

describe('aplicarListaLimpa', () => {
  it('mantém empresa ativa, com celular, não MEI e sem impedimento', () => {
    const resultado = aplicarListaLimpa(
      [empresa('11222333000181', '+5511987654321')],
      CONTEXTO_VAZIO,
    );
    expect(resultado.limpas.map((item) => item.cnpj)).toEqual(['11222333000181']);
    expect(resultado.removidasPorRegra).toEqual({
      semCelular: 0,
      inativa: 0,
      mei: 0,
      telefoneCompartilhado: 0,
      recebeuNosUltimos90Dias: 0,
      naoAceitouContato: 0,
    });
  });

  it('remove quem não tem celular (ausente ou telefone fixo)', () => {
    const resultado = aplicarListaLimpa(
      [
        empresa('11222333000181', ''),
        empresa('37335118000180', '+551130000000'),
        empresa('99888777000155', '+5511987654321'),
      ],
      CONTEXTO_VAZIO,
    );
    expect(resultado.removidasPorRegra.semCelular).toBe(2);
    expect(resultado.limpas.map((item) => item.cnpj)).toEqual(['99888777000155']);
  });

  it('remove empresa inativa', () => {
    const resultado = aplicarListaLimpa(
      [
        empresa('11222333000181', '+5511987654321', {
          situacaoCodigo: 'CLOSED',
          situacao: 'baixada',
        }),
        empresa('37335118000180', '+5511971564144'),
      ],
      CONTEXTO_VAZIO,
    );
    expect(resultado.removidasPorRegra.inativa).toBe(1);
    expect(resultado.limpas.map((item) => item.cnpj)).toEqual(['37335118000180']);
  });

  it('remove MEI', () => {
    const resultado = aplicarListaLimpa(
      [
        empresa('11222333000181', '+5511987654321', { ehMei: true }),
        empresa('37335118000180', '+5511971564144'),
      ],
      CONTEXTO_VAZIO,
    );
    expect(resultado.removidasPorRegra.mei).toBe(1);
    expect(resultado.limpas.map((item) => item.cnpj)).toEqual(['37335118000180']);
  });

  it('sem sinal da origem, remove quem tem a raiz do CNPJ no nome (MEI)', () => {
    const resultado = aplicarListaLimpa(
      [
        {
          cnpj: '65232287000120',
          razaoSocial: '65.232.287 FULANO DE TAL',
          celular: '+5513988880001',
        },
      ],
      CONTEXTO_VAZIO,
    );
    expect(resultado.removidasPorRegra.mei).toBe(1);
    expect(resultado.limpas).toEqual([]);
  });

  it('mantém MEI não checado na lista e conta quantos são', () => {
    const resultado = aplicarListaLimpa(
      [
        empresa('11222333000181', '+5511987654321', { ehMei: null }),
        { cnpj: '37335118000180', razaoSocial: 'Sem MEI', celular: '+5511971564144' },
        empresa('99888777000155', '', { ehMei: null }),
        empresa('41222333000101', '+5511981110001'),
      ],
      CONTEXTO_VAZIO,
    );
    expect(resultado.removidasPorRegra.mei).toBe(0);
    expect(resultado.limpas).toHaveLength(3);
    expect(resultado.meiNaoChecado).toBe(2);
  });

  it('remove telefone que aparece em vários CNPJs (os dois lados)', () => {
    const resultado = aplicarListaLimpa(
      [
        empresa('11222333000181', '+5511987654321'),
        empresa('37335118000180', '+5511987654321'),
        empresa('99888777000155', '+5511971564144'),
      ],
      CONTEXTO_VAZIO,
    );
    expect(resultado.removidasPorRegra.telefoneCompartilhado).toBe(2);
    expect(resultado.limpas.map((item) => item.cnpj)).toEqual(['99888777000155']);
  });

  it('remove quem recebeu mensagem nos últimos 90 dias', () => {
    const contexto: ContextoListaLimpa = {
      telefonesRecentes90Dias: new Set(['+5511987654321']),
      naoAceitouContato: new Set(),
    };
    const resultado = aplicarListaLimpa(
      [empresa('11222333000181', '+5511987654321'), empresa('37335118000180', '+5511971564144')],
      contexto,
    );
    expect(resultado.removidasPorRegra.recebeuNosUltimos90Dias).toBe(1);
    expect(resultado.limpas.map((item) => item.cnpj)).toEqual(['37335118000180']);
  });

  it('nunca mantém quem está em "não aceitou contato", mesmo perfeito', () => {
    const contexto: ContextoListaLimpa = {
      telefonesRecentes90Dias: new Set(),
      naoAceitouContato: new Set(['+5511987654321']),
    };
    const resultado = aplicarListaLimpa(
      [empresa('11222333000181', '+5511987654321'), empresa('37335118000180', '+5511971564144')],
      contexto,
    );
    expect(resultado.removidasPorRegra.naoAceitouContato).toBe(1);
    expect(resultado.limpas.map((item) => item.cnpj)).toEqual(['37335118000180']);
  });

  it('remove pela Empresa (id) mesmo quando o celular mudou', () => {
    const contexto: ContextoListaLimpa = {
      telefonesRecentes90Dias: new Set(),
      empresasRecentes90Dias: new Set(['emp-recente']),
      naoAceitouContato: new Set(),
      empresasNaoAceitouContato: new Set(['emp-bloqueada']),
    };
    const resultado = aplicarListaLimpa(
      [
        empresa('11222333000181', '+5511987654321', { id: 'emp-recente' }),
        empresa('37335118000180', '+5511971564144', { id: 'emp-bloqueada' }),
        empresa('99888777000155', '+5511981110001', { id: 'emp-livre' }),
      ],
      contexto,
    );
    expect(resultado.removidasPorRegra.recebeuNosUltimos90Dias).toBe(1);
    expect(resultado.removidasPorRegra.naoAceitouContato).toBe(1);
    expect(resultado.limpas.map((item) => item.id)).toEqual(['emp-livre']);
  });

  it('conta a Empresa uma vez só quando cai nas duas regras', () => {
    const contexto: ContextoListaLimpa = {
      telefonesRecentes90Dias: new Set(['+5511987654321']),
      empresasRecentes90Dias: new Set(['emp-1']),
      naoAceitouContato: new Set(['+5511987654321']),
      empresasNaoAceitouContato: new Set(['emp-1']),
    };
    const resultado = aplicarListaLimpa(
      [empresa('11222333000181', '+5511987654321', { id: 'emp-1' })],
      contexto,
    );
    expect(resultado.removidasPorRegra.recebeuNosUltimos90Dias).toBe(1);
    expect(resultado.removidasPorRegra.naoAceitouContato).toBe(0);
    expect(resultado.limpas).toHaveLength(0);
  });
});
