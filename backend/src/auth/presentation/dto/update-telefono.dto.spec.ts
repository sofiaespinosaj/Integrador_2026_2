import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { UpdateTelefonoDto } from './update-telefono.dto.js';

const revisar = (telefono: unknown) => {
  const dto = plainToInstance(UpdateTelefonoDto, { telefono });
  return { dto, errores: validateSync(dto) };
};

describe('UpdateTelefonoDto', () => {
  it('acepta un celular y le quita espacios, guiones y paréntesis', () => {
    const { dto, errores } = revisar(' 300 123-4567 ');
    expect(errores).toHaveLength(0);
    expect(dto.telefono).toBe('3001234567');
  });

  it('acepta el prefijo internacional y la cadena vacía (quitar el teléfono)', () => {
    expect(revisar('+573001234567').errores).toHaveLength(0);
    expect(revisar('').errores).toHaveLength(0);
  });

  it('rechaza letras, números cortos o largos y valores que no son texto', () => {
    for (const malo of ['abc1234567', '12345', '1234567890123456', '300+1234567', 3001234567, null]) {
      expect(revisar(malo).errores.length, String(malo)).toBeGreaterThan(0);
    }
  });
});
