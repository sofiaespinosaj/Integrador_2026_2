import { describe, expect, it } from 'vitest';
import { normalizarTelefono, telefonoValido } from './telefono';

describe('teléfono de contacto', () => {
  it('quita espacios, guiones y paréntesis', () => {
    expect(normalizarTelefono(' (300) 123-4567 ')).toBe('3001234567');
  });

  it('acepta celulares, el prefijo «+» y el vacío (quitarlo)', () => {
    for (const bueno of ['3001234567', '300 123 4567', '+573001234567', '']) expect(telefonoValido(bueno), bueno).toBe(true);
  });

  it('rechaza letras, números cortos o largos', () => {
    for (const malo of ['abc1234567', '12345', '1234567890123456', '300+1234567']) expect(telefonoValido(malo), malo).toBe(false);
  });
});
