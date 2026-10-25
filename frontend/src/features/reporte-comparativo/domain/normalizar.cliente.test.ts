import { describe, expect, it } from 'vitest';
import { RespuestaNoValida, normalizarVistaCliente } from './normalizar';

// HU19 · T57 — La vista del CLIENTE (la que arma `construirVista` del backend para ese rol) pasa por aquí antes de una pantalla. No trae IA, confianza ni borradores; las
// diferencias son solo las confirmadas por el conductor y no traen `origen` ni `estado`. Lo que no tiene la forma esperada se descarta o se rechaza; los opcionales ausentes
// quedan AUSENTES (nunca null ni undefined a la vista).
const dif = (extra: Record<string, unknown> = {}) => ({
  id: 'd1', tipo: 'golpe', tipoEtiqueta: 'Golpe', categoria: 'dano_nuevo', categoriaEtiqueta: 'Posible daño nuevo', comentario: 'Golpe en el capó',
  clienteTeniaObservaciones: false, marcaCliente: false, comentarioCliente: null, ...extra,
});
const ang = (extra: Record<string, unknown> = {}) => ({
  angulo: 'capo', etiqueta: 'Capó', resultado: 'comparable', motivoExcepcion: null, textoExcepcion: null, fotoInicialId: 'fi', fotoFinalId: 'ff', diferencias: [dif()], ...extra,
});
const bruta = (extra: Record<string, unknown> = {}) => ({
  estado: 'confirmado_conductor', modo: 'manual', textoModo: 'Revisado por tu conductor, sin análisis automático', sinBasePreexistentes: false, reporteInicialDisponible: true,
  advertencias: [], porcentaje: 88.9, porcentajeProvisional: false, cobertura: 0.9, explicacionPorcentaje: 'De los 9 ángulos que pudimos comparar, 8 quedaron igual (88,9 %).',
  explicacionCobertura: 'Se compararon 9 de 10 ángulos exigidos', angulosExigidos: 10, angulosComparables: 9, confirmadoAt: '2026-10-26T10:00:00.000Z', respondidoAt: null,
  conObservaciones: null, comentarioCliente: null, escaladoAt: null, resueltoAt: null, motivoResolucion: null, sinRespuesta: false, angulos: [ang()], ...extra,
});

describe('normalizarVistaCliente', () => {
  it('conserva lo útil, trae las diferencias confirmadas con su categoría y omite los nulos', () => {
    const v = normalizarVistaCliente(bruta());
    expect(v).toMatchObject({ estado: 'confirmado_conductor', modo: 'manual', porcentaje: 88.9, reporteInicialDisponible: true, angulosExigidos: 10, sinRespuesta: false });
    expect(v.respondidoAt).toBeUndefined();
    expect(v.motivoResolucion).toBeUndefined();
    const a = v.angulos[0]!;
    expect(a).toMatchObject({ angulo: 'capo', etiqueta: 'Capó', resultado: 'comparable', fotoInicialId: 'fi', fotoFinalId: 'ff' });
    expect(a.diferencias[0]).toEqual({
      id: 'd1', tipo: 'golpe', tipoEtiqueta: 'Golpe', categoria: 'dano_nuevo', categoriaEtiqueta: 'Posible daño nuevo', comentario: 'Golpe en el capó',
      clienteTeniaObservaciones: false, marcaCliente: false,
    });
    expect(JSON.stringify(v)).not.toMatch(/null|undefined|NaN/);
  });

  it('rechaza lo que no es una vista del cliente: no-objeto, estado que el cliente no ve, sin ángulos', () => {
    for (const malo of [null, 7, 'x', [], {}, bruta({ estado: 'borrador_ia' }), bruta({ estado: 'generando' }), bruta({ angulos: 'no' }), bruta({ modo: 'otro' })]) {
      expect(() => normalizarVistaCliente(malo)).toThrow(RespuestaNoValida);
    }
  });

  it('descarta el ángulo o la diferencia mal formados, sin tumbar la vista', () => {
    const v = normalizarVistaCliente(bruta({ angulos: [ang({ angulo: '' }), ang({ resultado: 'raro' }), ang({ diferencias: [dif({ id: '' }), dif({ id: 'ok' }), 'basura'] })] }));
    expect(v.angulos).toHaveLength(1);
    expect(v.angulos[0]!.diferencias.map((d) => d.id)).toEqual(['ok']);
  });

  it('nunca deja pasar IA, confianza, banda ni borradores aunque el servidor los mande por error', () => {
    const v = normalizarVistaCliente(bruta({ porcentajeIa: 66.7, proveedor: 'x', modelo: 'y', llamadas: 9, tokens: 5, angulos: [ang({ estadoIa: 'analizado', marca: 'igual', preexistentesSugeridos: [{ hallazgoId: 'h' }], diferencias: [dif({ confianza: 0.93, banda: 'alta', tipoIa: 'rayon', descripcion: 'texto de la IA', estado: 'propuesta', origen: 'ia' })] })] }));
    const texto = JSON.stringify(v);
    for (const prohibido of ['porcentajeIa', 'proveedor', 'modelo', 'llamadas', 'tokens', 'estadoIa', 'marca"', 'preexistentesSugeridos', 'confianza', 'banda', 'tipoIa', 'texto de la IA', 'propuesta', '0.93']) {
      expect(texto, prohibido).not.toContain(prohibido);
    }
  });

  it('un comparable sin las dos fotos queda sin fotos; uno no comparable muestra su motivo y no tiene fotos', () => {
    const a = normalizarVistaCliente(bruta({ angulos: [ang({ fotoFinalId: null }), ang({ angulo: 'tablero', resultado: 'no_comparable', textoExcepcion: 'No había luz suficiente para una foto clara', diferencias: [] })] })).angulos;
    expect(a[0]!.fotoInicialId).toBeUndefined();
    expect(a[1]!.fotoInicialId).toBeUndefined();
    expect(a[1]!.textoExcepcion).toMatch(/luz/);
  });

  it('el porcentaje fuera de rango o no numérico se omite (nunca 0 % por error); lo que dijo el cliente y la resolución se conservan', () => {
    for (const p of [-1, 101, Number.NaN, '80', null]) expect(normalizarVistaCliente(bruta({ porcentaje: p })).porcentaje).toBeUndefined();
    const v = normalizarVistaCliente(bruta({ estado: 'resuelto_admin', conObservaciones: true, comentarioCliente: 'No estoy de acuerdo', motivoResolucion: 'Se revisaron las fotos', respondidoAt: '2026-10-26T11:00:00.000Z', resueltoAt: '2026-10-26T12:00:00.000Z' }));
    expect(v).toMatchObject({ conObservaciones: true, comentarioCliente: 'No estoy de acuerdo', motivoResolucion: 'Se revisaron las fotos' });
  });

  it('una diferencia que el cliente ya había señalado conserva su marca y su comentario', () => {
    const d = normalizarVistaCliente(bruta({ angulos: [ang({ diferencias: [dif({ marcaCliente: true, comentarioCliente: 'No lo vi así', clienteTeniaObservaciones: true })] })] })).angulos[0]!.diferencias[0]!;
    expect(d).toMatchObject({ marcaCliente: true, comentarioCliente: 'No lo vi así', clienteTeniaObservaciones: true });
  });
});
