import { describe, expect, it } from 'vitest';
import {
  CODIGOS_ERRO_MAPEADOS,
  ErroModeloDesativado,
  ErroModeloPausado,
  criarErroDoCodigo,
  mapearCodigoErro,
} from '../src/index.js';

describe('erros de Modelo pausado e desativado na Meta', () => {
  it.each([
    [132015, ErroModeloPausado, /pausado/],
    [132016, ErroModeloDesativado, /desativado/],
  ] as const)('o código %i é mapeado e vira a classe própria', (codigo, classe, significado) => {
    expect(CODIGOS_ERRO_MAPEADOS).toContain(codigo);
    expect(mapearCodigoErro(codigo)).toMatchObject({ codigo, pausarCampanha: false });
    expect(mapearCodigoErro(codigo)?.significado).toMatch(significado);

    const erro = criarErroDoCodigo(codigo, 'Template is paused');
    expect(erro).toBeInstanceOf(classe);
    expect(erro).toMatchObject({ codigo, pausarCampanha: false });
    expect(erro.infoMapeada?.codigo).toBe(codigo);
  });
});
