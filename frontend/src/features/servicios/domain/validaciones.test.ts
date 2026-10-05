import { describe, expect, it } from 'vitest';
import {
  contadorIndicaciones,
  LIMITES_PROVISIONALES,
  normalizarDireccion,
  normalizarIndicaciones,
  validarDireccion,
  validarIndicaciones,
} from './validaciones';

describe('validarDireccion', () => {
  it.each(['', '   ', '\n\t '])('vacía o solo espacios (%j) → «La dirección es obligatoria»', (texto) => {
    expect(validarDireccion(texto)).toBe('La dirección es obligatoria');
  });

  it('corta (4 caracteres) → entre 5 y 200', () => {
    expect(validarDireccion('Cra1')).toBe('La dirección debe tener entre 5 y 200 caracteres');
  });

  it('con 5 y con 200 caracteres es válida', () => {
    expect(validarDireccion('a'.repeat(5))).toBeNull();
    expect(validarDireccion('a'.repeat(200))).toBeNull();
  });

  it('con 201 caracteres no es válida', () => {
    expect(validarDireccion('a'.repeat(201))).toBe('La dirección debe tener entre 5 y 200 caracteres');
  });

  it('los espacios del inicio y del final no cuentan', () => {
    expect(validarDireccion('  ab  ')).toBe('La dirección debe tener entre 5 y 200 caracteres');
    expect(validarDireccion('  Cra 23 # 45-12  ')).toBeNull();
    expect(validarDireccion(`  ${'a'.repeat(200)}  `)).toBeNull();
  });

  it('usa los límites que se le pasen (los del servidor)', () => {
    const limites = { ...LIMITES_PROVISIONALES, direccion: { min: 10, max: 20 } };
    expect(validarDireccion('Cra 23 # 4', limites)).toBeNull();
    expect(validarDireccion('Cra 23', limites)).toBe('La dirección debe tener entre 10 y 20 caracteres');
    expect(validarDireccion('a'.repeat(21), limites)).toBe('La dirección debe tener entre 10 y 20 caracteres');
  });
});

describe('validarIndicaciones', () => {
  it.each(['', '   ', '\n'])('vacías (%j) son válidas (son opcionales)', (texto) => {
    expect(validarIndicaciones(texto)).toBeNull();
  });

  it('con 500 caracteres es válida y con 501 no', () => {
    expect(validarIndicaciones('a'.repeat(500))).toBeNull();
    expect(validarIndicaciones('a'.repeat(501))).toBe('Las indicaciones no pueden pasar de 500 caracteres');
  });

  it('los espacios del inicio y del final no cuentan', () => {
    expect(validarIndicaciones(`  ${'a'.repeat(500)}  `)).toBeNull();
  });

  it('acepta varias líneas', () => {
    expect(validarIndicaciones('Llaves en portería.\nTorre 2, apto 502')).toBeNull();
  });

  it('usa el máximo que se le pase', () => {
    const limites = { ...LIMITES_PROVISIONALES, indicacionesMax: 10 };
    expect(validarIndicaciones('a'.repeat(11), limites)).toBe('Las indicaciones no pueden pasar de 10 caracteres');
  });
});

describe('normalización', () => {
  it('la dirección se recorta', () => {
    expect(normalizarDireccion('  Cra 23 # 45-12  ')).toBe('Cra 23 # 45-12');
  });

  it('las indicaciones vacías o de solo espacios son «ausentes»', () => {
    expect(normalizarIndicaciones('')).toBeUndefined();
    expect(normalizarIndicaciones('   \n ')).toBeUndefined();
    expect(normalizarIndicaciones('  Llaves en portería  ')).toBe('Llaves en portería');
  });
});

describe('contadorIndicaciones', () => {
  it('cuenta el texto recortado contra el máximo', () => {
    expect(contadorIndicaciones('')).toBe('0/500');
    expect(contadorIndicaciones('  hola  ')).toBe('4/500');
    expect(contadorIndicaciones('a'.repeat(501))).toBe('501/500');
  });
});
