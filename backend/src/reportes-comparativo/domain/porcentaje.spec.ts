import { describe, expect, it } from 'vitest';
import type { Categoria, EstadoDiferencia, ResultadoAngulo } from './clasificacion.js';
import { explicarCobertura, explicarPorcentaje, porcentajeIa, resumirAuditado, type AnguloParaCalculo, type DiferenciaParaCalculo } from './porcentaje.js';

const dif = (estado: EstadoDiferencia, categoria: Categoria | null, origen: 'ia' | 'conductor' = 'conductor'): DiferenciaParaCalculo => ({ origen, estado, categoria });
const ang = (resultado: ResultadoAngulo, ...diferencias: DiferenciaParaCalculo[]): AnguloParaCalculo => ({ resultado, diferencias });
const iguales = (n: number) => Array.from({ length: n }, () => ang('comparable'));

// LA MISMA tabla de casos se usa en sql/prueba-ejecutable.sql (E-porcentaje): si cambia aquí, cambia allá.
const CASOS: ReadonlyArray<{ nombre: string; angulos: AnguloParaCalculo[]; porcentaje: number | null; comparables: number; exigidos: number; conCambios: number }> = [
  {
    nombre: '10 comparables, 2 con cambios (1 de ellas preexistente) = 90 %',
    angulos: [...iguales(7), ang('comparable', dif('confirmada', 'dano_nuevo')), ang('comparable', dif('confirmada', 'preexistente')), ang('comparable', dif('corregida', 'preexistente'))],
    porcentaje: 90, comparables: 10, exigidos: 10, conCambios: 1,
  },
  { nombre: 'sin ningún ángulo comparable: no hay porcentaje', angulos: [ang('no_comparable'), ang('sin_base_inicial')], porcentaje: null, comparables: 0, exigidos: 1, conCambios: 0 },
  { nombre: 'ningún ángulo en absoluto', angulos: [], porcentaje: null, comparables: 0, exigidos: 0, conCambios: 0 },
  { nombre: 'todo igual = 100 %', angulos: iguales(4), porcentaje: 100, comparables: 4, exigidos: 4, conCambios: 0 },
  { nombre: 'todo con cambios = 0 %', angulos: [ang('comparable', dif('confirmada', 'dano_nuevo')), ang('comparable', dif('agregada_a_mano', 'alteracion_pintura'))], porcentaje: 0, comparables: 2, exigidos: 2, conCambios: 2 },
  { nombre: 'dos diferencias en el mismo ángulo cuentan un solo ángulo', angulos: [ang('comparable', dif('confirmada', 'dano_nuevo'), dif('confirmada', 'dano_nuevo')), ...iguales(3)], porcentaje: 75, comparables: 4, exigidos: 4, conCambios: 1 },
  { nombre: 'propuestas y descartadas no restan', angulos: [ang('comparable', dif('propuesta', 'dano_nuevo', 'ia'), dif('descartada', 'dano_nuevo', 'ia')), ...iguales(1)], porcentaje: 100, comparables: 2, exigidos: 2, conCambios: 0 },
  { nombre: 'los no comparables y sin base no entran en el cociente', angulos: [...iguales(2), ang('no_comparable'), ang('sin_base_inicial'), ang('comparable', dif('confirmada', 'dano_nuevo'))], porcentaje: 66.7, comparables: 3, exigidos: 4, conCambios: 1 },
  { nombre: 'redondea .5 hacia arriba (1 de 16 = 6,25 → 6,3)', angulos: [...iguales(1), ...Array.from({ length: 15 }, () => ang('comparable', dif('confirmada', 'dano_nuevo')))], porcentaje: 6.3, comparables: 16, exigidos: 16, conCambios: 15 },
];

describe('HU19 · porcentaje de coincidencia, definición A (RH19-20 a RH19-22)', () => {
  for (const caso of CASOS) {
    it(caso.nombre, () => {
      const r = resumirAuditado(caso.angulos);
      expect(r.porcentaje).toBe(caso.porcentaje);
      expect(r.comparables).toBe(caso.comparables);
      expect(r.exigidos).toBe(caso.exigidos);
      expect(r.conCambios).toBe(caso.conCambios);
    });
  }

  it('la cobertura es comparables sobre exigidos (comparables + no comparables)', () => {
    const r = resumirAuditado([...iguales(8), ang('no_comparable'), ang('no_comparable'), ang('sin_base_inicial')]);
    expect(r.exigidos).toBe(10);
    expect(r.cobertura).toBe(0.8);
  });

  it('sin exigidos no hay cobertura', () => {
    expect(resumirAuditado([ang('sin_base_inicial')]).cobertura).toBeNull();
  });
});

describe('HU19 · porcentaje crudo de la IA (RH19-21)', () => {
  it('cuenta los comparables con al menos una diferencia propuesta por la IA, sin importar su estado', () => {
    const angulos = [ang('comparable', dif('propuesta', null, 'ia')), ang('comparable', dif('descartada', 'dano_nuevo', 'ia')), ang('comparable'), ang('comparable')];
    expect(porcentajeIa(angulos)).toBe(50);
  });

  it('ignora las diferencias del conductor', () => {
    expect(porcentajeIa([ang('comparable', dif('agregada_a_mano', 'dano_nuevo', 'conductor')), ang('comparable')])).toBe(100);
  });

  it('sin comparables es nulo', () => {
    expect(porcentajeIa([ang('no_comparable')])).toBeNull();
  });
});

describe('HU19 · frases para el usuario (RH19-23)', () => {
  it('explica el porcentaje en una frase', () => {
    const r = resumirAuditado(CASOS[0]!.angulos);
    expect(explicarPorcentaje(r)).toBe('De los 10 ángulos que pudimos comparar, 9 quedaron igual que cuando recibimos tu vehículo (90 %).');
  });

  it('usa decimales con coma y el singular', () => {
    expect(explicarPorcentaje(resumirAuditado(CASOS[7]!.angulos))).toContain('(66,7 %)');
    expect(explicarPorcentaje(resumirAuditado(iguales(1)))).toBe('El único ángulo que pudimos comparar quedó igual que cuando recibimos tu vehículo (100 %).');
    expect(explicarPorcentaje(resumirAuditado([ang('comparable', dif('confirmada', 'dano_nuevo'))]))).toBe(
      'El único ángulo que pudimos comparar no quedó igual que cuando recibimos tu vehículo (0 %).',
    );
    expect(explicarPorcentaje(resumirAuditado([...iguales(1), ang('comparable', dif('confirmada', 'dano_nuevo'))]))).toBe(
      'De los 2 ángulos que pudimos comparar, 1 quedó igual que cuando recibimos tu vehículo (50 %).',
    );
  });

  it('sin porcentaje dice que no se pudo comparar y nunca imprime NaN, null ni undefined', () => {
    const textos = [explicarPorcentaje(resumirAuditado([])), explicarCobertura(resumirAuditado([])), explicarPorcentaje(resumirAuditado([ang('no_comparable')]))];
    for (const t of textos) expect(t).not.toMatch(/NaN|null|undefined/);
    expect(textos[0]).toBe('No se pudo comparar ningún ángulo.');
  });

  it('explica la cobertura y los ángulos no fotografiados', () => {
    expect(explicarCobertura(resumirAuditado([...iguales(8), ang('no_comparable'), ang('no_comparable')]))).toBe('Se compararon 8 de 10 ángulos exigidos. 2 ángulos no se pudieron fotografiar.');
    expect(explicarCobertura(resumirAuditado([...iguales(9), ang('no_comparable')]))).toContain('1 ángulo no se pudo fotografiar');
    expect(explicarCobertura(resumirAuditado(iguales(3)))).toBe('Se compararon 3 de 3 ángulos exigidos.');
  });
});
