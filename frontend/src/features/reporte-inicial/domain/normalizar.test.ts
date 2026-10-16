import { describe, expect, it } from 'vitest';
import { RespuestaNoValida, normalizarAvisos, normalizarPendientes, normalizarRespuesta } from './normalizar';

// HU15 · T33 · RH15-65. Todo lo que llega del servidor pasa por aquí antes de llegar a una pantalla: lo que no tiene la forma esperada se descarta
// o rechaza, y los opcionales ausentes quedan AUSENTES (nunca null ni undefined a la vista).
const hallazgo = (cambios: Record<string, unknown> = {}) => ({
  id: 'h1',
  fotoId: 'f1',
  tipo: 'rayon',
  etiquetaTipo: 'Rayón',
  origen: 'ia',
  estado: 'propuesto',
  noCoincide: false,
  ...cambios,
});
const vista = (cambios: Record<string, unknown> = {}) => ({
  disponible: true,
  id: 'r1',
  version: 1,
  estado: 'borrador_ia',
  sinRespuesta: false,
  fotos: [{ fotoId: 'f1', angulo: 'frontal', etiqueta: 'Frente' }],
  hallazgos: [hallazgo()],
  ...cambios,
});

describe('normalizarRespuesta', () => {
  it('{ disponible: false } pasa tal cual (el cliente aún no ve el reporte)', () => {
    expect(normalizarRespuesta({ disponible: false })).toEqual({ disponible: false });
  });

  it('una vista completa del conductor se conserva', () => {
    const entrada = vista({
      generadoPor: 'ia',
      analisisParcial: false,
      ronda: 1,
      escalado: false,
      resumen: { confirmados: 1, descartados: 0, agregados: 0, propuestos: 1, bajaConfianza: 0 },
      respuesta: { respondidoAt: '2026-10-16T10:00:00.000Z', aceptado: false, conCorrecciones: false, comentario: 'No veo el rayón' },
      respuestaAnterior: { comentario: 'Antes dijo esto' },
      hallazgos: [hallazgo({ zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 }, banda: 'media', textoBanda: 'Confianza media', descripcion: 'Rayón largo', comentario: 'ok' })],
    });
    const r = normalizarRespuesta(entrada);
    expect(r).toMatchObject({ disponible: true, id: 'r1', estado: 'borrador_ia', generadoPor: 'ia', ronda: 1 });
    expect(r.disponible && r.hallazgos[0]).toMatchObject({ zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 }, banda: 'media', textoBanda: 'Confianza media', descripcion: 'Rayón largo' });
    expect(r.disponible && r.respuesta).toMatchObject({ aceptado: false, comentario: 'No veo el rayón' });
    expect(r.disponible && r.respuestaAnterior).toEqual({ comentario: 'Antes dijo esto' });
  });

  it('la vista del cliente (sin campos del conductor) se acepta y los opcionales ausentes siguen ausentes', () => {
    const r = normalizarRespuesta(vista({ estado: 'enviado_cliente', enviadoAt: '2026-10-16T09:00:00.000Z', hallazgos: [hallazgo({ estado: 'confirmado' })] }));
    expect(r.disponible).toBe(true);
    if (r.disponible) {
      expect(Object.keys(r)).not.toContain('generadoPor');
      expect(Object.keys(r)).not.toContain('resumen');
      expect(Object.keys(r.hallazgos[0]!)).not.toContain('banda');
      expect(Object.keys(r.hallazgos[0]!)).not.toContain('zona');
    }
  });

  it('nunca deja pasar null ni undefined: los opcionales con null se omiten', () => {
    const r = normalizarRespuesta(vista({ enviadoAt: null, motivoManual: null, respuesta: null, hallazgos: [hallazgo({ zona: null, banda: null, descripcion: null, comentario: null })] }));
    expect(JSON.stringify(r)).not.toMatch(/null|undefined/);
  });

  it('una zona inválida se quita (el hallazgo se conserva sin zona)', () => {
    for (const zona of [{ x: 0.9, y: 0.1, ancho: 0.5, alto: 0.2 }, { x: Number.NaN, y: 0, ancho: 0.1, alto: 0.1 }, { x: 0.1 }, 'arriba', []]) {
      const r = normalizarRespuesta(vista({ hallazgos: [hallazgo({ zona })] }));
      expect(r.disponible && r.hallazgos).toHaveLength(1);
      expect(r.disponible && 'zona' in r.hallazgos[0]!).toBe(false);
    }
  });

  it('una banda desconocida se quita; un tipo o estado de hallazgo desconocido descarta ese hallazgo', () => {
    const r = normalizarRespuesta(
      vista({ hallazgos: [hallazgo({ id: 'a', banda: 'altísima' }), hallazgo({ id: 'b', tipo: 'quemado' }), hallazgo({ id: 'c', estado: 'raro' }), hallazgo({ id: 'd', origen: 'alien' }), hallazgo({ id: 'e' })] }),
    );
    expect(r.disponible && r.hallazgos.map((h) => h.id)).toEqual(['a', 'e']);
    expect(r.disponible && 'banda' in r.hallazgos[0]!).toBe(false);
  });

  it('elementos que no son objetos o sin id se descartan, sin romper el resto', () => {
    const r = normalizarRespuesta(vista({ hallazgos: [null, 7, 'x', { id: '' }, hallazgo()], fotos: [null, { fotoId: 'f1', angulo: 'frontal', etiqueta: 'Frente' }, { fotoId: 5 }] }));
    expect(r.disponible && r.hallazgos).toHaveLength(1);
    expect(r.disponible && r.fotos).toHaveLength(1);
  });

  it('una etiqueta de tipo vacía o rara se reemplaza por «Otro daño»; noCoincide siempre es booleano', () => {
    const r = normalizarRespuesta(vista({ hallazgos: [hallazgo({ etiquetaTipo: '   ', noCoincide: 'si' }), hallazgo({ id: 'h2', etiquetaTipo: 'null' })] }));
    expect(r.disponible && r.hallazgos.map((h) => h.etiquetaTipo)).toEqual(['Otro daño', 'Otro daño']);
    expect(r.disponible && r.hallazgos[0]!.noCoincide).toBe(false);
  });

  it('el resumen con números raros se normaliza a enteros no negativos', () => {
    const r = normalizarRespuesta(vista({ resumen: { confirmados: 2, descartados: Number.NaN, agregados: -3, propuestos: '4', bajaConfianza: 1.5 } }));
    expect(r.disponible && r.resumen).toEqual({ confirmados: 2, descartados: 0, agregados: 0, propuestos: 0, bajaConfianza: 0 });
  });

  it('sinRespuesta siempre es booleano', () => {
    const rara = normalizarRespuesta(vista({ sinRespuesta: 'si' }));
    expect(rara.disponible && rara.sinRespuesta).toBe(false);
    const r = normalizarRespuesta(vista({ sinRespuesta: undefined }));
    expect(r.disponible && r.sinRespuesta).toBe(false);
  });

  it.each([
    ['null', null],
    ['texto', 'hola'],
    ['lista', []],
    ['sin disponible', { id: 'r1' }],
    ['disponible no booleano', { disponible: 'si' }],
    ['sin id', vista({ id: undefined })],
    ['estado desconocido', vista({ estado: 'raro' })],
    ['versión inválida', vista({ version: 'uno' })],
    ['hallazgos que no es lista', vista({ hallazgos: 'x' })],
    ['fotos que no es lista', vista({ fotos: null })],
  ])('rechaza con RespuestaNoValida: %s', (_n, entrada) => {
    expect(() => normalizarRespuesta(entrada)).toThrow(RespuestaNoValida);
  });
});

describe('normalizarAvisos y normalizarPendientes', () => {
  const aviso = { servicioId: 's1', reporteId: 'r1', version: 2, estado: 'con_discrepancia', conCorrecciones: false, respondidoAt: '2026-10-16T10:00:00.000Z', escalado: false };
  const pendiente = { servicioId: 's1', reporteId: 'r1', version: 1, enviadoAt: '2026-10-16T09:00:00.000Z', sinRespuesta: true };

  it('conservan los válidos y descartan los raros', () => {
    expect(normalizarAvisos([aviso, null, { ...aviso, estado: 'enviado_cliente' }, { ...aviso, servicioId: '' }, { ...aviso, respondidoAt: 5 }])).toEqual([aviso]);
    expect(normalizarPendientes([pendiente, 7, { ...pendiente, enviadoAt: undefined }, { ...pendiente, reporteId: 3 }])).toEqual([pendiente]);
  });

  it('algo que no es lista da lista vacía, nunca un error ni undefined', () => {
    for (const raro of [null, undefined, {}, 'x', 3]) {
      expect(normalizarAvisos(raro)).toEqual([]);
      expect(normalizarPendientes(raro)).toEqual([]);
    }
  });

  it('los booleanos raros quedan en false', () => {
    expect(normalizarAvisos([{ ...aviso, conCorrecciones: 'si', escalado: 1 }])[0]).toMatchObject({ conCorrecciones: false, escalado: false });
    expect(normalizarPendientes([{ ...pendiente, sinRespuesta: 'si' }])[0]!.sinRespuesta).toBe(false);
  });
});
