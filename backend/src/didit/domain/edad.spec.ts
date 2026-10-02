import { edadEn, parsearFechaNacimiento } from './edad.js';

describe('parsearFechaNacimiento', () => {
  it.each([
    ['1998-04-12', { anio: 1998, mes: 4, dia: 12 }],
    ['1998-04-12T00:00:00Z', { anio: 1998, mes: 4, dia: 12 }],
    ['10-MAY-1995', { anio: 1995, mes: 5, dia: 10 }],
    ['2-dic-2001', { anio: 2001, mes: 12, dia: 2 }],
    ['15 AGO 1990', { anio: 1990, mes: 8, dia: 15 }],
    ['15-AUG-1990', { anio: 1990, mes: 8, dia: 15 }],
  ])('entiende %s', (texto, esperado) => {
    expect(parsearFechaNacimiento(texto)).toEqual(esperado);
  });

  it.each(['', 'hola', '10-XYZ-1995', '2001-02-30', '31-ABR-2000', '1998/04/12'])('no entiende «%s»', (texto) => {
    expect(parsearFechaNacimiento(texto)).toBeNull();
  });
});

describe('edadEn (día de Colombia)', () => {
  const nacio = { anio: 2008, mes: 9, dia: 30 };

  it('cumple 18 el día de su cumpleaños', () => {
    expect(edadEn(nacio, new Date('2026-09-30T15:00:00Z'))).toBe(18);
  });

  it('la víspera tiene 17', () => {
    expect(edadEn(nacio, new Date('2026-09-29T15:00:00Z'))).toBe(17);
  });

  it('a las 11 p. m. del 29 en Colombia (ya 30 en UTC) todavía tiene 17', () => {
    expect(edadEn(nacio, new Date('2026-09-30T04:00:00Z'))).toBe(17);
  });

  it('a las 12:30 a. m. del 30 en Colombia ya tiene 18', () => {
    expect(edadEn(nacio, new Date('2026-09-30T05:30:00Z'))).toBe(18);
  });
});
