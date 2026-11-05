import { describe, expect, it } from 'vitest';
import {
  contadorIndicaciones,
  contadorNotas,
  LIMITES_PROVISIONALES,
  normalizarDireccion,
  normalizarIndicaciones,
  normalizarNotas,
  validarDireccion,
  validarIndicaciones,
  validarNotas,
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

describe('validarNotas (HUM4)', () => {
  it.each(['', '   ', '\n'])('vacías (%j) son válidas (son opcionales)', (texto) => {
    expect(validarNotas(texto)).toBeNull();
  });

  it('con 300 caracteres es válida y con 301 no', () => {
    expect(validarNotas('a'.repeat(300))).toBeNull();
    expect(validarNotas('a'.repeat(301))).toBe('Las notas no pueden pasar de 300 caracteres');
  });

  it('los espacios del inicio y del final no cuentan para la longitud', () => {
    expect(validarNotas(`  ${'a'.repeat(300)}  `)).toBeNull();
  });

  it('acepta varias líneas', () => {
    expect(validarNotas('Cuidado con el espejo.\nNo tocar el polarizado.')).toBeNull();
  });

  it('usa el máximo que se le pase', () => {
    const limites = { ...LIMITES_PROVISIONALES, notasMax: 10 };
    expect(validarNotas('a'.repeat(11), limites)).toBe('Las notas no pueden pasar de 10 caracteres');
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

  it('las notas vacías o de solo espacios son «ausentes» (HUM4)', () => {
    expect(normalizarNotas('')).toBeUndefined();
    expect(normalizarNotas('   \n ')).toBeUndefined();
    expect(normalizarNotas('  Cuidado con los tapetes  ')).toBe('Cuidado con los tapetes');
  });
});

describe('contadorIndicaciones y contadorNotas', () => {
  it('contadorIndicaciones cuenta el texto recortado contra el máximo de 500', () => {
    expect(contadorIndicaciones('')).toBe('0/500');
    expect(contadorIndicaciones('  hola  ')).toBe('4/500');
    expect(contadorIndicaciones('a'.repeat(501))).toBe('501/500');
  });

  it('contadorNotas cuenta el texto recortado contra el máximo de 300 (HUM4)', () => {
    expect(contadorNotas('')).toBe('0/300');
    expect(contadorNotas('  hola  ')).toBe('4/300');
    expect(contadorNotas('a'.repeat(301))).toBe('301/300');
  });
});
