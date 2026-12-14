import { describe, expect, it } from 'vitest';
import { calcularRestante24h, LIMITE_META_24H, limitarLote24h } from './limite-24h';

function lote(telefones: string[]) {
  return telefones.map((telefoneE164, i) => ({ id: `e${i}`, telefoneE164 }));
}

describe('limite de 250 empresas diferentes em 24h', () => {
  it('o limite da Meta para negócio não verificado é 250', () => {
    expect(LIMITE_META_24H).toBe(250);
  });

  it('o restante conta telefones distintos já enviados', () => {
    expect(calcularRestante24h(['+5511', '+5511', '+5522'])).toBe(248);
    expect(calcularRestante24h(Array.from({ length: 250 }, (_, i) => `+55${i}`))).toBe(0);
    expect(calcularRestante24h(Array.from({ length: 300 }, (_, i) => `+55${i}`))).toBe(0);
  });

  it('corta o lote pelo restante: 249 já enviados, só 1 empresa nova sai', () => {
    const ja = Array.from({ length: 249 }, (_, i) => `+5511000${String(i).padStart(4, '0')}`);
    const resultado = limitarLote24h(lote(['+55999990001', '+55999990002', '+55999990003']), {
      telefonesJaEnviados: ja,
    });
    expect(resultado.restanteAntes).toBe(1);
    expect(resultado.aceitos.map((e) => e.telefoneE164)).toEqual(['+55999990001']);
    expect(resultado.adiados).toHaveLength(2);
    expect(resultado.distintosNovos).toBe(1);
  });

  it('telefone já enviado ou repetido no lote não consome vaga nova', () => {
    const ja = Array.from({ length: 250 }, (_, i) => `+5511000${String(i).padStart(4, '0')}`);
    const repetido = ja[0] as string;
    const resultado = limitarLote24h(lote([repetido, '+55999990001', '+55999990001']), {
      telefonesJaEnviados: ja,
    });
    // Só o já enviado sai; as duas novas esperam (restante zero), e a
    // repetição da nova não conta como vaga extra.
    expect(resultado.aceitos.map((e) => e.telefoneE164)).toEqual([repetido]);
    expect(resultado.adiados).toHaveLength(2);
  });

  it('sem nada enviado, o lote inteiro de empresas distintas sai', () => {
    const resultado = limitarLote24h(lote(['+551', '+552', '+551']));
    expect(resultado.aceitos).toHaveLength(3);
    expect(resultado.distintosNovos).toBe(2);
  });
});
