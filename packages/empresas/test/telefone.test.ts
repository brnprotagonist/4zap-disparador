import { describe, expect, it } from 'vitest';
import { normalizarTelefoneBrasil, primeiroCelularE164 } from '../src/index.js';

describe('normalizarTelefoneBrasil', () => {
  it('celular nacional vira E.164 +55', () => {
    expect(normalizarTelefoneBrasil('(11) 98765-4321')).toEqual({
      e164: '+5511987654321',
      ehCelular: true,
    });
  });

  it('celular já com +55 é mantido', () => {
    expect(normalizarTelefoneBrasil('+5511971564144')?.ehCelular).toBe(true);
  });

  it('fixo não é celular, mas é E.164 válido', () => {
    expect(normalizarTelefoneBrasil('1130000000')).toEqual({
      e164: '+551130000000',
      ehCelular: false,
    });
  });

  it('número curto ou inválido volta undefined', () => {
    expect(normalizarTelefoneBrasil('123')).toBeUndefined();
    expect(normalizarTelefoneBrasil('(11) 8765-4321')).toBeUndefined();
  });

  it('primeiroCelularE164 pula fixos', () => {
    expect(
      primeiroCelularE164([
        { numero: '+551130000000', tipoCodigo: 'LANDLINE' },
        { numero: '+5511971564144', tipoCodigo: 'MOBILE' },
      ]),
    ).toBe('+5511971564144');
    expect(primeiroCelularE164([{ numero: '+551130000000' }])).toBeUndefined();
  });
});
