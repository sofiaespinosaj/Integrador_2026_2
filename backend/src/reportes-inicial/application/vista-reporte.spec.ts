import { LIMITES_REPORTE } from '../domain/limites.js';
import type { FotoDeInspeccion, HallazgoRegistro, ReporteRegistro } from './reportes.repositorio.js';
import { construirVista, type VistaReporte } from './vista-reporte.js';

// HU15 · T11 · RH15-27, RH15-38, RH15-65, RH15-17. La vista del reporte RECORTADA SEGÚN EL ROL. El cliente nunca recibe la banda ni el número de
// confianza, ni borradores, ni hallazgos descartados o sin revisar, ni datos técnicos del análisis. El conductor y el administrador reciben la
// BANDA (nunca el número). Nada de `NaN`, `undefined` ni `null` hacia la app: lo que no hay, se omite.
const ENVIO = new Date('2026-10-16T08:00:00.000Z');
const HORA = 3_600_000;

const reporte = (extra: Partial<ReporteRegistro> = {}): ReporteRegistro => ({
  id: 'r1',
  inspeccionId: 'i1',
  servicioId: 's1',
  version: 1,
  estado: 'enviado_cliente',
  generadoPor: 'ia',
  motivoManual: null,
  analisisParcial: false,
  reclamadoAt: ENVIO,
  intentos: 2,
  lotesCompletados: 3,
  llamadas: 3,
  tokens: 9876,
  proveedor: 'proveedor-secreto',
  modelo: 'modelo-secreto',
  versionPrompt: 'danos-v1',
  hashRespuesta: 'a'.repeat(64),
  revisadoPor: 'u-cond',
  revisadoAt: ENVIO,
  enviadoAt: ENVIO,
  respondidoPor: null,
  respondidoAt: null,
  conCorrecciones: null,
  comentarioCliente: null,
  ronda: 0,
  escaladoAt: null,
  vistoConductorAt: null,
  createdAt: ENVIO,
  ...extra,
});

const hallazgo = (id: string, extra: Partial<HallazgoRegistro> = {}): HallazgoRegistro => ({
  id,
  reporteId: 'r1',
  fotoId: 'f1',
  tipo: 'rayon',
  zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 },
  confianza: 0.8,
  origen: 'ia',
  estado: 'confirmado',
  descripcion: 'rayón en la puerta',
  comentario: null,
  noCoincide: false,
  comentarioCliente: null,
  autorId: null,
  ...extra,
});

const foto = (id: string, angulo: string): FotoDeInspeccion => ({ id, inspeccionId: 'i1', angulo, ruta: `i1/${id}-ruta-secreta.jpg`, estado: 'confirmada' });
const FOTOS = [foto('f2', 'trasera'), foto('f1', 'frontal'), foto('f3', 'angulo_raro')];

const HALLAZGOS = [
  hallazgo('h-confirmado'),
  hallazgo('h-propuesto', { estado: 'propuesto', confianza: 0.3 }),
  hallazgo('h-descartado', { estado: 'descartado' }),
  hallazgo('h-manual', { origen: 'conductor', estado: 'agregado_a_mano', confianza: null, autorId: 'u-cond', comentario: 'golpe en el paragolpes', descripcion: null }),
  hallazgo('h-cliente', { origen: 'cliente', estado: 'agregado_a_mano', confianza: null, autorId: 'u-cli', comentario: 'falta esta', descripcion: null, fotoId: 'f2' }),
];

const vista = (rol: string, r: ReporteRegistro = reporte(), hallazgos = HALLAZGOS, ahora = new Date(ENVIO.getTime() + HORA), anterior: ReporteRegistro | null = null) =>
  construirVista({ rol, reporte: r, hallazgos, fotos: FOTOS, anterior, ahora, limites: LIMITES_REPORTE });
const completa = (v: ReturnType<typeof vista>): VistaReporte => {
  if (!v.disponible) throw new Error('se esperaba una vista disponible');
  return v;
};

// Ningún valor nulo, indefinido o NaN en toda la respuesta, a cualquier profundidad.
function sinValoresNulos(valor: unknown, ruta = 'vista'): void {
  expect(valor, ruta).not.toBeNull();
  expect(valor, ruta).not.toBeUndefined();
  if (typeof valor === 'number') expect(Number.isNaN(valor), ruta).toBe(false);
  if (Array.isArray(valor)) valor.forEach((v, i) => sinValoresNulos(v, `${ruta}[${i}]`));
  else if (typeof valor === 'object') for (const [k, v] of Object.entries(valor as object)) sinValoresNulos(v, `${ruta}.${k}`);
}

describe('el CLIENTE (RH15-27)', () => {
  it('no ve un reporte generándose, en borrador ni reemplazado: responde «aún no disponible»', () => {
    for (const estado of ['generando', 'borrador_ia', 'borrador_manual', 'reemplazado'] as const) {
      expect(vista('cliente', reporte({ estado })), estado).toEqual({ disponible: false });
    }
  });

  it('ve el reporte enviado, aceptado o con discrepancia', () => {
    for (const estado of ['enviado_cliente', 'aceptado', 'con_discrepancia'] as const) {
      expect(vista('cliente', reporte({ estado })).disponible, estado).toBe(true);
    }
  });

  it('solo recibe los hallazgos CONFIRMADOS o agregados a mano: nunca los propuestos ni los descartados', () => {
    const v = completa(vista('cliente'));
    expect(v.hallazgos.map((h) => h.id)).toEqual(['h-confirmado', 'h-manual', 'h-cliente']);
  });

  it('NO recibe la banda ni el número de confianza, ni el texto de la banda', () => {
    const v = completa(vista('cliente'));
    const texto = JSON.stringify(v);
    expect(texto).not.toMatch(/confianza|banda|Confianza/i);
    for (const h of v.hallazgos) expect(h).not.toHaveProperty('banda');
    expect(v).not.toHaveProperty('resumen');
  });

  it('NO recibe nada técnico del análisis: proveedor, modelo, prompt, hash, tokens, llamadas, intentos, rutas ni quién lo revisó', () => {
    const texto = JSON.stringify(completa(vista('cliente')));
    expect(texto).not.toMatch(/proveedor|modelo|prompt|hash|tokens|llamadas|intentos|lotes|ruta|revisadoPor|reclamado|generadoPor|motivoManual|analisisParcial|u-cond|u-cli/i);
    expect(texto).not.toMatch(/secret/);
  });

  it('los hallazgos de «agregado_a_mano» y «confirmado» llevan su texto en español, la zona aproximada y los comentarios', () => {
    const v = completa(vista('cliente'));
    expect(v.hallazgos[0]).toEqual({
      id: 'h-confirmado',
      fotoId: 'f1',
      tipo: 'rayon',
      etiquetaTipo: 'Rayón',
      zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 },
      origen: 'ia',
      estado: 'confirmado',
      descripcion: 'rayón en la puerta',
      noCoincide: false,
    });
    expect(v.hallazgos[1]).toMatchObject({ id: 'h-manual', comentario: 'golpe en el paragolpes', origen: 'conductor' });
  });

  it('recibe todas las fotos del reporte en el orden de la plantilla, con su etiqueta, y nunca la ruta del archivo', () => {
    const v = completa(vista('cliente'));
    expect(v.fotos).toEqual([
      { fotoId: 'f1', angulo: 'frontal', etiqueta: 'Frente' },
      { fotoId: 'f2', angulo: 'trasera', etiqueta: 'Trasera' },
      { fotoId: 'f3', angulo: 'angulo_raro', etiqueta: 'Foto' },
    ]);
  });

  it('ve sus propias marcas y comentarios sobre los hallazgos', () => {
    const v = completa(vista('cliente', reporte(), [hallazgo('h1', { noCoincide: true, comentarioCliente: 'No lo veo' })]));
    expect(v.hallazgos[0]).toMatchObject({ noCoincide: true, comentarioCliente: 'No lo veo' });
  });
});

describe('el CONDUCTOR y el ADMINISTRADOR (solo leen la banda)', () => {
  it.each(['conductor', 'admin'])('%s ve todos los hallazgos (también propuestos y descartados) con su origen y estado', (rol) => {
    const v = completa(vista(rol, reporte({ estado: 'borrador_ia' })));
    expect(v.hallazgos.map((h) => [h.id, h.estado])).toEqual([
      ['h-confirmado', 'confirmado'],
      ['h-propuesto', 'propuesto'],
      ['h-descartado', 'descartado'],
      ['h-manual', 'agregado_a_mano'],
      ['h-cliente', 'agregado_a_mano'],
    ]);
  });

  it('la banda sale del número (baja < 0,4 ≤ media < 0,75 ≤ alta) y NUNCA viaja el número', () => {
    const hallazgos = [hallazgo('a', { confianza: 0.3 }), hallazgo('b', { confianza: 0.5 }), hallazgo('c', { confianza: 0.9 })];
    const v = completa(vista('conductor', reporte({ estado: 'borrador_ia' }), hallazgos));
    expect(v.hallazgos.map((h) => [h.banda, h.textoBanda])).toEqual([
      ['baja', 'Confianza baja'],
      ['media', 'Confianza media'],
      ['alta', 'Confianza alta'],
    ]);
    expect(JSON.stringify(v)).not.toMatch(/"confianza"|0\.3|0\.5|0\.9/);
  });

  it('un hallazgo a mano (sin confianza) no lleva banda', () => {
    const v = completa(vista('conductor', reporte({ estado: 'borrador_manual' }), [HALLAZGOS[3]!]));
    expect(v.hallazgos[0]).not.toHaveProperty('banda');
    expect(v.hallazgos[0]).not.toHaveProperty('textoBanda');
  });

  it('incluye el resumen: confirmados, descartados, agregados a mano, propuestos y de confianza baja (sin contar los descartados)', () => {
    const hallazgos = [
      hallazgo('a', { confianza: 0.2, estado: 'propuesto' }),
      hallazgo('b', { confianza: 0.2, estado: 'confirmado' }),
      hallazgo('c', { confianza: 0.2, estado: 'descartado' }),
      hallazgo('d', { confianza: 0.9, estado: 'confirmado' }),
      hallazgo('e', { origen: 'conductor', estado: 'agregado_a_mano', confianza: null }),
    ];
    const v = completa(vista('conductor', reporte({ estado: 'borrador_ia' }), hallazgos));
    expect(v.resumen).toEqual({ confirmados: 2, descartados: 1, agregados: 1, propuestos: 1, bajaConfianza: 2 });
  });

  it('incluye cómo se generó el reporte (IA o manual), el motivo y si el análisis fue parcial', () => {
    const v = completa(vista('conductor', reporte({ estado: 'borrador_manual', generadoPor: 'manual', motivoManual: 'tope_excedido', analisisParcial: true })));
    expect(v).toMatchObject({ generadoPor: 'manual', motivoManual: 'tope_excedido', analisisParcial: true });
  });

  it('pero tampoco recibe lo técnico del proveedor ni las rutas', () => {
    const texto = JSON.stringify(completa(vista('conductor', reporte({ estado: 'borrador_ia' }))));
    expect(texto).not.toMatch(/proveedor|modelo|prompt|hash|tokens|llamadas|intentos|ruta|reclamado/i);
    expect(texto).not.toMatch(/secret/);
  });

  it('un reporte generándose se ve (solo el estado y el avance), sin hallazgos todavía', () => {
    const v = completa(vista('conductor', reporte({ estado: 'generando', enviadoAt: null, revisadoPor: null }), []));
    expect(v).toMatchObject({ estado: 'generando', hallazgos: [] });
    expect(v).not.toHaveProperty('enviadoAt');
  });

  it('la respuesta del cliente (aceptó o no, con correcciones y su comentario) la ve el conductor', () => {
    const respondido = new Date(ENVIO.getTime() + 2 * HORA);
    const acepto = completa(vista('conductor', reporte({ estado: 'aceptado', respondidoAt: respondido, respondidoPor: 'u-cli', conCorrecciones: true, comentarioCliente: 'Todo bien' })));
    expect(acepto.respuesta).toEqual({ respondidoAt: respondido.toISOString(), aceptado: true, conCorrecciones: true, comentario: 'Todo bien' });
    const rechazo = completa(vista('conductor', reporte({ estado: 'con_discrepancia', respondidoAt: respondido, respondidoPor: 'u-cli', conCorrecciones: true, comentarioCliente: null })));
    expect(rechazo.respuesta).toEqual({ respondidoAt: respondido.toISOString(), aceptado: false, conCorrecciones: true });
  });

  it('el CLIENTE no recibe el bloque «respuesta» ni «respuestaAnterior» (ya sabe lo que respondió)', () => {
    const respondido = new Date(ENVIO.getTime() + 2 * HORA);
    const v = completa(vista('cliente', reporte({ estado: 'aceptado', respondidoAt: respondido, respondidoPor: 'u-cli', conCorrecciones: false })));
    expect(v).not.toHaveProperty('respuesta');
    expect(v).not.toHaveProperty('respuestaAnterior');
    expect(v.respondidoAt).toBe(respondido.toISOString());
  });

  it('en una versión nueva, el conductor ve lo que el cliente comentó en la versión anterior', () => {
    const anterior = reporte({ id: 'r0', version: 1, estado: 'reemplazado', comentarioCliente: 'No coincide el rayón' });
    const v = completa(vista('conductor', reporte({ version: 2, estado: 'borrador_manual', enviadoAt: null }), HALLAZGOS, new Date(), anterior));
    expect(v.respuestaAnterior).toEqual({ comentario: 'No coincide el rayón' });
    const sinComentario = completa(vista('conductor', reporte({ version: 2, estado: 'borrador_manual', enviadoAt: null }), HALLAZGOS, new Date(), reporte({ version: 1, estado: 'reemplazado' })));
    expect(sinComentario).not.toHaveProperty('respuestaAnterior');
  });

  it('marca si la discrepancia se escaló a administración', () => {
    const v = completa(vista('admin', reporte({ estado: 'con_discrepancia', ronda: 3, escaladoAt: ENVIO })));
    expect(v).toMatchObject({ ronda: 3, escalado: true });
  });
});

describe('«sin respuesta» se CALCULA al leer (RH15-38)', () => {
  const en = (ms: number) => completa(vista('conductor', reporte(), HALLAZGOS, new Date(ENVIO.getTime() + ms)));

  it('23 h 59 min 59 s → todavía no; 24 h exactas → sí; más → sí', () => {
    expect(en(24 * HORA - 1000).sinRespuesta).toBe(false);
    expect(en(24 * HORA).sinRespuesta).toBe(true);
    expect(en(30 * HORA).sinRespuesta).toBe(true);
  });

  it('solo cuenta mientras el reporte sigue «enviado_cliente»: aceptado, con discrepancia o en borrador no están «sin respuesta»', () => {
    for (const estado of ['aceptado', 'con_discrepancia', 'borrador_ia', 'generando'] as const) {
      const v = completa(vista('conductor', reporte({ estado }), HALLAZGOS, new Date(ENVIO.getTime() + 99 * HORA)));
      expect(v.sinRespuesta, estado).toBe(false);
    }
  });

  it('el cliente también lo ve (para su recordatorio) y lo respeta el plazo configurado', () => {
    const v = completa(construirVista({ rol: 'cliente', reporte: reporte(), hallazgos: [], fotos: [], anterior: null, ahora: new Date(ENVIO.getTime() + 3 * HORA), limites: { ...LIMITES_REPORTE, horasSinRespuesta: 2 } }));
    expect(v.sinRespuesta).toBe(true);
  });
});

describe('forma de la respuesta (RH15-65)', () => {
  it.each(['cliente', 'conductor', 'admin'])('%s: ningún valor nulo, indefinido ni NaN a ninguna profundidad; las fechas son texto ISO', (rol) => {
    const v = vista(rol, reporte({ estado: 'aceptado', respondidoAt: new Date(ENVIO.getTime() + HORA), respondidoPor: 'u-cli', conCorrecciones: false }));
    sinValoresNulos(v);
    const c = completa(v);
    expect(c.enviadoAt).toBe(ENVIO.toISOString());
    expect(c.respondidoAt).toBe(new Date(ENVIO.getTime() + HORA).toISOString());
  });

  it('un hallazgo sin zona, sin descripción y sin comentarios omite esas claves (no las deja en null)', () => {
    const h = hallazgo('h', { zona: null, descripcion: null, comentario: null, comentarioCliente: null });
    const v = completa(vista('cliente', reporte(), [h]));
    for (const clave of ['zona', 'descripcion', 'comentario', 'comentarioCliente']) expect(v.hallazgos[0]).not.toHaveProperty(clave);
  });

  it('un tipo que no está en el catálogo (dato corrupto) nunca muestra «undefined»', () => {
    const v = completa(vista('conductor', reporte({ estado: 'borrador_ia' }), [hallazgo('h', { tipo: 'incendio' as never })]));
    expect(JSON.stringify(v)).not.toMatch(/undefined|null/);
    expect(v.hallazgos[0]?.etiquetaTipo).toBe('Otro daño');
  });

  it('una confianza corrupta (fuera de 0–1) no tiene banda y no rompe la vista', () => {
    const v = completa(vista('conductor', reporte({ estado: 'borrador_ia' }), [hallazgo('h', { confianza: 7 })]));
    expect(v.hallazgos[0]).not.toHaveProperty('banda');
  });

  it('un rol desconocido nunca recibe nada: se trata como el cliente más restringido (no disponible)', () => {
    expect(vista('otro')).toEqual({ disponible: false });
  });
});
