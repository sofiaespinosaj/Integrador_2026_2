import { describe, expect, it } from 'vitest';
import { construirCorreccion, construirEntradaDiferencia, validarFormularioDiferencia } from './formulario';
import { AVISO_IA_CONDUCTOR, etiquetaAccesibleDiferencia, etiquetaEstadoDiferencia, estaRevisada, textoDelAngulo, textoMarca, tituloDiferencia } from './textos';
import type { VistaAnguloComparativo, VistaDiferenciaComparativa } from './tipos';

// HU19 · T38 — Textos y reglas de formulario de la pantalla del conductor. Nunca «null», «undefined» ni «NaN» a la vista.
const dif = (extra: Partial<VistaDiferenciaComparativa> = {}): VistaDiferenciaComparativa => ({ id: 'd1', origen: 'ia', estado: 'propuesta', tipo: 'golpe', tipoEtiqueta: 'Golpe', ...extra });

describe('textos de la diferencia', () => {
  it('título con número y tipo; sin tipo, «Otro daño»', () => {
    expect(tituloDiferencia(dif(), 2)).toBe('Diferencia 2: Golpe');
    expect(tituloDiferencia(dif({ tipo: undefined, tipoEtiqueta: undefined }), 1)).toBe('Diferencia 1: Otro daño');
  });

  it('estado en español según el estado y el origen', () => {
    expect(etiquetaEstadoDiferencia(dif({ estado: 'propuesta' }))).toMatch(/por revisar/i);
    expect(etiquetaEstadoDiferencia(dif({ estado: 'confirmada' }))).toBe('Confirmada');
    expect(etiquetaEstadoDiferencia(dif({ estado: 'corregida' }))).toBe('Corregida');
    expect(etiquetaEstadoDiferencia(dif({ estado: 'descartada' }))).toBe('Descartada');
    expect(etiquetaEstadoDiferencia(dif({ estado: 'agregada_a_mano', origen: 'conductor' }))).toBe('Agregada por ti');
  });

  it('solo la propuesta está sin revisar', () => {
    expect(estaRevisada(dif())).toBe(false);
    for (const estado of ['confirmada', 'corregida', 'descartada', 'agregada_a_mano'] as const) expect(estaRevisada(dif({ estado }))).toBe(true);
  });

  it('la etiqueta accesible EMPIEZA por el título visible y suma estado, categoría y banda', () => {
    const e = etiquetaAccesibleDiferencia(dif({ categoria: 'dano_nuevo', categoriaEtiqueta: 'Posible daño nuevo', banda: 'baja', textoBanda: 'Confianza baja (provisional)' }), 1, 'Frente');
    expect(e.startsWith('Diferencia 1: Golpe')).toBe(true);
    expect(e).toMatch(/Frente/);
    expect(e).toMatch(/por revisar/i);
    expect(e).toMatch(/Posible daño nuevo/);
    expect(e).toMatch(/Confianza baja/);
    expect(e).not.toMatch(/undefined|null|NaN/);
  });
});

describe('textoMarca', () => {
  it('cada marca en español', () => {
    expect(textoMarca('pendiente')).toBe('Sin revisar');
    expect(textoMarca('igual')).toBe('Sin diferencias');
    expect(textoMarca('con_diferencias')).toBe('Con diferencias');
  });
});

describe('textoDelAngulo', () => {
  const ang = (extra: Partial<VistaAnguloComparativo>): VistaAnguloComparativo => ({ angulo: 'frente', etiqueta: 'Frente', resultado: 'comparable', marca: 'pendiente', diferencias: [], preexistentesSugeridos: [], ...extra });
  it('comparable: nada que explicar', () => expect(textoDelAngulo(ang({}))).toBeNull());
  it('no comparable: el motivo del servidor, o uno genérico', () => {
    expect(textoDelAngulo(ang({ resultado: 'no_comparable', textoExcepcion: 'No había luz suficiente para una foto clara' }))).toMatch(/luz/);
    expect(textoDelAngulo(ang({ resultado: 'no_comparable' }))).toMatch(/no se pudo comparar/i);
  });
  it('sin base inicial: lo dice', () => expect(textoDelAngulo(ang({ resultado: 'sin_base_inicial' }))).toMatch(/foto inicial/i));
});

describe('formulario de la diferencia', () => {
  it('exige el tipo; con tipo es válido', () => {
    expect(validarFormularioDiferencia({ tipo: null, hallazgoInicialId: null, comentario: '' })).toMatchObject({ valido: false });
    expect(validarFormularioDiferencia({ tipo: 'golpe', hallazgoInicialId: null, comentario: '' })).toEqual({ valido: true, error: null });
  });

  it('un tipo fuera del enum no es válido', () => {
    expect(validarFormularioDiferencia({ tipo: 'ovni', hallazgoInicialId: null, comentario: '' }).valido).toBe(false);
  });

  it('el comentario no pasa del límite', () => {
    expect(validarFormularioDiferencia({ tipo: 'golpe', hallazgoInicialId: null, comentario: 'x'.repeat(281) }).valido).toBe(false);
  });

  it('construirEntradaDiferencia omite lo vacío y recorta el comentario', () => {
    expect(construirEntradaDiferencia('frente', { tipo: 'golpe', hallazgoInicialId: null, comentario: '  ' })).toEqual({ angulo: 'frente', tipo: 'golpe' });
    expect(construirEntradaDiferencia('frente', { tipo: 'rayon', hallazgoInicialId: 'h1', comentario: ' Nota ' })).toEqual({ angulo: 'frente', tipo: 'rayon', hallazgoInicialId: 'h1', comentario: 'Nota' });
  });

  it('construirCorreccion: acción «corregir» con el tipo nuevo y el enlace opcional', () => {
    expect(construirCorreccion('abolladura', null)).toEqual({ accion: 'corregir', tipoFinal: 'abolladura' });
    expect(construirCorreccion('rayon', 'h9')).toEqual({ accion: 'corregir', tipoFinal: 'rayon', hallazgoInicialId: 'h9' });
  });
});

describe('aviso de la IA', () => {
  it('dice que no es una decisión y no usa «fotos finales» (CA-25)', () => {
    expect(AVISO_IA_CONDUCTOR).toMatch(/No es una decisión/);
    expect(AVISO_IA_CONDUCTOR).not.toMatch(/fotos finales/i);
  });
});
