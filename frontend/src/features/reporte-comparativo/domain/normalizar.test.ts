import { describe, expect, it } from 'vitest';
import { RespuestaNoValida, normalizarVista } from './normalizar';

// HU19 · T37 — Todo lo que llega del servidor pasa por aquí antes de una pantalla: lo que no tiene la forma esperada se descarta o se rechaza, y los
// opcionales ausentes quedan AUSENTES (nunca null ni undefined a la vista).
const dif = (extra: Record<string, unknown> = {}) => ({ id: 'd1', origen: 'ia', tipo: 'golpe', tipoEtiqueta: 'Golpe', estado: 'propuesta', categoria: null, categoriaEtiqueta: null, comentario: null, banda: 'media', textoBanda: 'Confianza media (provisional)', ...extra });
const ang = (extra: Record<string, unknown> = {}) => ({
  angulo: 'frente',
  etiqueta: 'Frente',
  resultado: 'comparable',
  motivoExcepcion: null,
  textoExcepcion: null,
  fotoInicialId: 'fi',
  fotoFinalId: 'ff',
  estadoIa: 'analizado',
  marca: 'pendiente',
  diferencias: [dif()],
  preexistentesSugeridos: [{ hallazgoId: 'h1', tipo: 'rayon', tipoEtiqueta: 'Rayón', noCoincide: false }],
  ...extra,
});
const bruta = (extra: Record<string, unknown> = {}) => ({
  estado: 'borrador_ia',
  modo: 'ia',
  textoModo: 'Comparación con apoyo de análisis automático, revisada por tu conductor',
  motivoManual: null,
  analisisParcial: false,
  sinBasePreexistentes: false,
  advertencias: [],
  porcentaje: 80,
  porcentajeProvisional: true,
  cobertura: 1,
  explicacionPorcentaje: '4 de 5 ángulos sin cambios',
  explicacionCobertura: '5 de 5 ángulos',
  angulosExigidos: 5,
  angulosComparables: 5,
  confirmadoAt: null,
  sinRespuesta: false,
  angulos: [ang()],
  ...extra,
});

describe('normalizarVista', () => {
  it('una vista completa conserva lo útil y omite los nulos', () => {
    const v = normalizarVista(bruta());
    expect(v).toMatchObject({ estado: 'borrador_ia', modo: 'ia', porcentaje: 80, porcentajeProvisional: true, angulosExigidos: 5 });
    expect(v.motivoManual).toBeUndefined();
    expect(v.confirmadoAt).toBeUndefined();
    const a = v.angulos[0]!;
    expect(a).toMatchObject({ angulo: 'frente', resultado: 'comparable', fotoInicialId: 'fi', fotoFinalId: 'ff', marca: 'pendiente' });
    expect(a.diferencias[0]).toMatchObject({ id: 'd1', origen: 'ia', tipo: 'golpe', estado: 'propuesta', banda: 'media' });
    expect(a.diferencias[0]!.categoria).toBeUndefined();
    expect(a.preexistentesSugeridos).toEqual([{ hallazgoId: 'h1', tipo: 'rayon', tipoEtiqueta: 'Rayón', noCoincide: false }]);
    expect(JSON.stringify(v)).not.toMatch(/null|undefined|NaN/);
  });

  it('rechaza lo que no es una vista: no-objeto, estado raro, sin ángulos', () => {
    for (const malo of [null, 7, 'x', [], {}, bruta({ estado: 'inventado' }), bruta({ angulos: 'no' }), bruta({ modo: 'otro' })]) expect(() => normalizarVista(malo)).toThrow(RespuestaNoValida);
  });

  it('descarta el ángulo o la diferencia mal formados, sin tumbar la vista', () => {
    const v = normalizarVista(bruta({ angulos: [ang({ angulo: '' }), ang({ resultado: 'raro' }), ang({ diferencias: [dif({ id: '' }), dif({ estado: 'rara' }), dif({ id: 'ok' })] })] }));
    expect(v.angulos).toHaveLength(1);
    expect(v.angulos[0]!.diferencias.map((d) => d.id)).toEqual(['ok']);
  });

  it('el porcentaje fuera de rango o no numérico se omite (nunca 0 % por error)', () => {
    for (const p of [-1, 101, Number.NaN, '80', null]) expect(normalizarVista(bruta({ porcentaje: p })).porcentaje).toBeUndefined();
    expect(normalizarVista(bruta({ porcentaje: 0 })).porcentaje).toBe(0);
  });

  it('en un ángulo no comparable no hay fotos aunque el servidor las mande', () => {
    const a = normalizarVista(bruta({ angulos: [ang({ resultado: 'no_comparable', textoExcepcion: 'No había luz suficiente para una foto clara' })] })).angulos[0]!;
    expect(a.fotoInicialId).toBeUndefined();
    expect(a.fotoFinalId).toBeUndefined();
    expect(a.textoExcepcion).toMatch(/luz/);
  });

  it('un comparable sin las dos fotos queda sin fotos (la pantalla no inventa un par roto)', () => {
    const a = normalizarVista(bruta({ angulos: [ang({ fotoFinalId: null })] })).angulos[0]!;
    expect(a.fotoInicialId).toBeUndefined();
    expect(a.fotoFinalId).toBeUndefined();
  });

  it('la banda desconocida se omite y nunca llega el número de confianza', () => {
    const d = normalizarVista(bruta({ angulos: [ang({ diferencias: [dif({ banda: 'enorme', confianza: 0.93 })] })] })).angulos[0]!.diferencias[0]!;
    expect(d.banda).toBeUndefined();
    expect(JSON.stringify(d)).not.toMatch(/confianza|0\.93/);
  });

  it('la etiqueta del tipo vacía o basura cae a «Otro daño»; una diferencia sin tipo queda sin tipo', () => {
    const ds = normalizarVista(bruta({ angulos: [ang({ diferencias: [dif({ tipoEtiqueta: 'null' }), dif({ id: 'd2', tipo: null, tipoEtiqueta: null })] })] })).angulos[0]!.diferencias;
    expect(ds[0]!.tipoEtiqueta).toBe('Otro daño');
    expect(ds[1]!.tipo).toBeUndefined();
    expect(ds[1]!.tipoEtiqueta).toBeUndefined();
  });

  it('las advertencias son solo textos no vacíos', () => {
    expect(normalizarVista(bruta({ advertencias: ['Sin base de preexistentes', '', 7, null] })).advertencias).toEqual(['Sin base de preexistentes']);
  });
});
