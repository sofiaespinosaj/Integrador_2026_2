import { describe, expect, it } from 'vitest';
import { categoriaDe, esCambio, esVigente, ETIQUETAS_CATEGORIA, CATEGORIAS } from './clasificacion.js';

describe('HU19 · clasificación de las diferencias (RH19-24)', () => {
  it('con enlace al hallazgo inicial es preexistente, sea cual sea el tipo', () => {
    expect(categoriaDe({ hallazgoInicialId: 'h-1', tipoFinal: 'rayon' })).toBe('preexistente');
    expect(categoriaDe({ hallazgoInicialId: 'h-1', tipoFinal: 'alteracion_pintura' })).toBe('preexistente');
  });

  it('sin enlace y tipo alteracion_pintura es alteración de pintura', () => {
    expect(categoriaDe({ hallazgoInicialId: null, tipoFinal: 'alteracion_pintura' })).toBe('alteracion_pintura');
    expect(categoriaDe({ hallazgoInicialId: undefined, tipoFinal: 'alteracion_pintura' })).toBe('alteracion_pintura');
  });

  it('sin enlace y cualquier otro tipo es posible daño nuevo', () => {
    for (const tipo of ['rayon', 'golpe', 'abolladura', 'pieza_faltante']) {
      expect(categoriaDe({ hallazgoInicialId: null, tipoFinal: tipo })).toBe('dano_nuevo');
    }
  });

  it('un enlace vacío no cuenta como enlace', () => {
    expect(categoriaDe({ hallazgoInicialId: '', tipoFinal: 'golpe' })).toBe('dano_nuevo');
  });

  it('sin tipo final válido no hay categoría', () => {
    for (const malo of [null, undefined, '', 'toString', 'intacto', 'preexistente']) {
      expect(categoriaDe({ hallazgoInicialId: 'h-1', tipoFinal: malo })).toBeNull();
    }
  });

  it('solo el daño nuevo y la alteración de pintura cuentan como cambio; lo preexistente y lo sin categoría no', () => {
    expect(esCambio('dano_nuevo')).toBe(true);
    expect(esCambio('alteracion_pintura')).toBe(true);
    expect(esCambio('preexistente')).toBe(false);
    expect(esCambio(null)).toBe(false);
  });

  it('vigente es confirmada, corregida o agregada a mano', () => {
    expect(['propuesta', 'confirmada', 'corregida', 'descartada', 'agregada_a_mano'].map((e) => esVigente(e as never))).toEqual([false, true, true, false, true]);
  });

  it('cada categoría tiene su etiqueta en español', () => {
    for (const c of CATEGORIAS) expect(ETIQUETAS_CATEGORIA[c].length).toBeGreaterThan(3);
  });
});
