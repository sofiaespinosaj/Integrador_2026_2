import { describe, expect, it } from 'vitest';
import { iniciales, primerNombre, saludo } from './saludo';

describe('saludo', () => {
  it('usa el primer nombre', () => {
    expect(saludo('María José')).toBe('¡Hola, María!');
    expect(saludo('  Juan   Pablo ')).toBe('¡Hola, Juan!');
  });

  it.each([undefined, null, '', '   '])('sin nombre (%j) saluda sin nombre', (nombre) => {
    expect(saludo(nombre)).toBe('¡Hola!');
    expect(primerNombre(nombre)).toBe('');
  });

  it('un nombre muy largo no se recorta aquí (el recorte es visual)', () => {
    const largo = 'Maximiliano'.repeat(10);
    expect(saludo(largo)).toBe(`¡Hola, ${largo}!`);
  });

  it('nunca escribe undefined ni null', () => {
    for (const nombre of [undefined, null, '', ' ', 'Ana']) {
      expect(saludo(nombre)).not.toMatch(/undefined|null/);
    }
  });
});

describe('iniciales', () => {
  it('toma la del nombre y la del apellido, en mayúscula', () => {
    expect(iniciales('maría josé', 'pérez gómez')).toBe('MP');
    expect(iniciales('Álvaro', 'Ñañez')).toBe('ÁÑ');
  });

  it('con solo el nombre o solo el apellido, una sola', () => {
    expect(iniciales('Ana')).toBe('A');
    expect(iniciales('Ana', '   ')).toBe('A');
    expect(iniciales('', 'Pérez')).toBe('P');
  });

  it.each([[undefined, undefined], [null, null], ['', ''], ['  ', ' ']])('sin nada (%j, %j) devuelve null', (n, a) => {
    expect(iniciales(n, a)).toBeNull();
  });
});
