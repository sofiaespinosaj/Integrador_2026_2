import { ErrorReporte } from '../application/errores-reporte.js';
import { ReportesRepositorioMemoria } from './repositorio-en-memoria.js';

// HU15 · T08 · RH15-40, RH15-41, RH15-61. El repositorio EN MEMORIA debe rechazar EXACTAMENTE lo mismo que las funciones y los triggers de la
// migración B (sql/prueba-ejecutable.sql, casos R00–R15). Los casos llevan el nombre de su clave en esa prueba para poder cotejarlos.
// Dos casos de la prueba SQL no tienen equivalente aquí porque el puerto no los expone: R06d (insertar un hallazgo de cliente en un borrador:
// aquí el cliente solo agrega al responder, y en un borrador responder falla con REPORTE_NO_ADMITE_CAMBIOS) y R16 (poner comentarios en NULL
// al anonimizar: lo hace la migración D, no el backend).
const HORA = 3_600_000;

class Reloj {
  constructor(public ms = Date.parse('2026-10-16T08:00:00.000Z')) {}
  ahora = () => new Date(this.ms);
  avanzar(ms: number) {
    this.ms += ms;
  }
}

const CONDUCTOR = 'u-cond';
const OTRO_CONDUCTOR = 'u-otro';
const CLIENTE = 'u-cli';
const IA = (fotoId: string, extra: Record<string, unknown> = {}) => ({
  fotoId,
  tipo: 'rayon' as const,
  zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 },
  confianza: 0.8,
  descripcion: 'rayón en la puerta',
  ...extra,
});
const CONSUMO = { llamadas: 1, tokens: 1200, lotes: 1 };

function escenario(opciones: { iaActiva?: boolean } = {}) {
  const reloj = new Reloj();
  const repo = new ReportesRepositorioMemoria(reloj.ahora);
  repo.agregarServicio({ id: 's1', estado: 'inspeccion_inicial', conductorUserId: CONDUCTOR, clienteUserId: CLIENTE });
  repo.agregarInspeccion({ id: 'i1', servicioId: 's1', estado: 'cerrada' });
  repo.agregarFoto({ id: 'f1', inspeccionId: 'i1', angulo: 'frontal', ruta: 'i1/a.jpg', estado: 'confirmada' });
  repo.agregarFoto({ id: 'f2', inspeccionId: 'i1', angulo: 'trasera', ruta: 'i1/b.jpg', estado: 'confirmada' });
  const crear = async () => (await repo.crearReporte('i1', opciones.iaActiva ?? true)).reporte;
  return { repo, reloj, crear };
}

const falla = async (promesa: Promise<unknown>): Promise<ErrorReporte> => {
  try {
    await promesa;
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorReporte);
    return e as ErrorReporte;
  }
  throw new Error('se esperaba un error y no hubo ninguno');
};
const codigoDe = async (promesa: Promise<unknown>) => (await falla(promesa)).code;

// Lleva el reporte a «borrador_ia» con un hallazgo de IA sin revisar.
async function borradorIa(e: ReturnType<typeof escenario>) {
  const r = await e.crear();
  await e.repo.reclamarReporte(r.id, 3, 300);
  await e.repo.agregarHallazgosIa(r.id, [IA('f1')], CONSUMO);
  await e.repo.terminarAnalisis(r.id, { proveedor: 'prueba', modelo: 'modelo', versionPrompt: 'v1', hash: 'hash', motivoManual: null, parcial: false });
  const [hallazgo] = await e.repo.listarHallazgos(r.id);
  return { r, hallazgo: hallazgo! };
}

// Lleva el reporte a «enviado_cliente» (hallazgo de IA confirmado).
async function enviado(e: ReturnType<typeof escenario>) {
  const { r, hallazgo } = await borradorIa(e);
  await e.repo.auditarHallazgo(hallazgo.id, { estado: 'confirmado' });
  await e.repo.enviarReporte(r.id, CONDUCTOR);
  return { r, hallazgo };
}

const RESPUESTA = { aceptar: false, comentario: null, marcas: [], agregados: [], maxRondas: 3 };

describe('R00–R02 · crear', () => {
  it('R00: con la inspección abierta no se crea (INSPECCION_SIN_CERRAR) y una inspección inexistente es «no existe»', async () => {
    const e = escenario();
    e.repo.agregarInspeccion({ id: 'i2', servicioId: 's1', estado: 'en_curso' });
    expect(await codigoDe(e.repo.crearReporte('i2', true))).toBe('INSPECCION_SIN_CERRAR');
    expect(await codigoDe(e.repo.crearReporte('no-existe', true))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('R01: con IA nace «generando» (versión 1, generado por ia); sin IA nace «borrador_manual» con motivo ia_apagada', async () => {
    const con = await escenario({ iaActiva: true }).repo.crearReporte('i1', true);
    expect(con.creado).toBe(true);
    expect(con.reporte).toMatchObject({ estado: 'generando', version: 1, generadoPor: 'ia', motivoManual: null, intentos: 0, llamadas: 0, tokens: 0, ronda: 0 });

    const sin = await escenario().repo.crearReporte('i1', false);
    expect(sin.reporte).toMatchObject({ estado: 'borrador_manual', generadoPor: 'manual', motivoManual: 'ia_apagada' });
  });

  it('R02: es idempotente (devuelve el vigente, creado = false) y R02b: hay un solo vigente', async () => {
    const e = escenario();
    const a = await e.repo.crearReporte('i1', true);
    const b = await e.repo.crearReporte('i1', true);
    expect(b.creado).toBe(false);
    expect(b.reporte.id).toBe(a.reporte.id);
    expect((await e.repo.listarReportesDeInspeccion('i1')).filter((x) => x.estado !== 'reemplazado')).toHaveLength(1);
  });
});

describe('R03 · reclamar el análisis (solo uno gana)', () => {
  it('R03: el primero reclama (intentos 1); el segundo, con el reclamo vigente, no', async () => {
    const e = escenario();
    const r = await e.crear();
    expect(await e.repo.reclamarReporte(r.id, 3, 180)).toEqual({ reclamado: true, intentos: 1 });
    expect(await e.repo.reclamarReporte(r.id, 3, 180)).toEqual({ reclamado: false, estado: 'generando' });
  });

  it('dos reclamos a la vez: exactamente uno gana', async () => {
    const e = escenario();
    const r = await e.crear();
    const resultados = await Promise.all([e.repo.reclamarReporte(r.id, 3, 180), e.repo.reclamarReporte(r.id, 3, 180)]);
    expect(resultados.filter((x) => x.reclamado)).toHaveLength(1);
  });

  it('un reclamo caducado (pasó el tiempo del lease) se puede retomar y cuenta un intento más', async () => {
    const e = escenario();
    const r = await e.crear();
    await e.repo.reclamarReporte(r.id, 3, 180);
    e.reloj.avanzar(179_000);
    expect((await e.repo.reclamarReporte(r.id, 3, 180)).reclamado).toBe(false);
    e.reloj.avanzar(2_000);
    expect(await e.repo.reclamarReporte(r.id, 3, 180)).toEqual({ reclamado: true, intentos: 2 });
  });

  it('liberar el reclamo permite retomarlo enseguida', async () => {
    const e = escenario();
    const r = await e.crear();
    await e.repo.reclamarReporte(r.id, 3, 180);
    await e.repo.liberarReclamo(r.id);
    expect(await e.repo.reclamarReporte(r.id, 3, 180)).toEqual({ reclamado: true, intentos: 2 });
  });

  it('R03b: con los intentos agotados y el reclamo caducado, pasa solo a borrador_manual (fallo_proveedor)', async () => {
    const e = escenario();
    const r = await e.crear();
    await e.repo.reclamarReporte(r.id, 1, 180);
    e.reloj.avanzar(181_000);
    expect(await e.repo.reclamarReporte(r.id, 1, 180)).toEqual({ reclamado: false, estado: 'borrador_manual' });
    expect(await e.repo.obtenerReporte(r.id)).toMatchObject({ estado: 'borrador_manual', generadoPor: 'manual', motivoManual: 'fallo_proveedor', analisisParcial: false });
  });

  it('R03b con hallazgos ya detectados: queda marcado como análisis parcial', async () => {
    const e = escenario();
    const r = await e.crear();
    await e.repo.reclamarReporte(r.id, 1, 180);
    await e.repo.agregarHallazgosIa(r.id, [IA('f1')], CONSUMO);
    e.reloj.avanzar(181_000);
    await e.repo.reclamarReporte(r.id, 1, 180);
    expect((await e.repo.obtenerReporte(r.id))?.analisisParcial).toBe(true);
  });

  it('un reporte que no existe es «no existe»; uno que ya no se genera responde su estado sin reclamar', async () => {
    const e = escenario({ iaActiva: false });
    expect(await codigoDe(e.repo.reclamarReporte('no-existe', 3, 180))).toBe('REPORTE_NO_ENCONTRADO');
    const r = await e.crear();
    expect(await e.repo.reclamarReporte(r.id, 3, 180)).toEqual({ reclamado: false, estado: 'borrador_manual' });
  });
});

describe('R04–R05 · hallazgos de IA y fin del análisis', () => {
  it('R04: agrega hallazgos (origen ia, propuesto) y suma llamadas, tokens y lotes', async () => {
    const e = escenario();
    const r = await e.crear();
    expect(await e.repo.agregarHallazgosIa(r.id, [IA('f1')], CONSUMO)).toEqual({ insertados: 1 });
    expect(await e.repo.obtenerReporte(r.id)).toMatchObject({ llamadas: 1, tokens: 1200, lotesCompletados: 1 });
    const [h] = await e.repo.listarHallazgos(r.id);
    expect(h).toMatchObject({ fotoId: 'f1', tipo: 'rayon', origen: 'ia', estado: 'propuesto', confianza: 0.8, noCoincide: false, comentario: null, comentarioCliente: null, autorId: null });
  });

  it('una llamada fallida suma la llamada y no el lote (para retomar solo lo que falta)', async () => {
    const e = escenario();
    const r = await e.crear();
    await e.repo.agregarHallazgosIa(r.id, [], { llamadas: 1, tokens: 0, lotes: 0 });
    expect(await e.repo.obtenerReporte(r.id)).toMatchObject({ llamadas: 1, tokens: 0, lotesCompletados: 0 });
  });

  it.each([
    ['R04b: tipo fuera del enum', { tipo: 'incendio' }],
    ['R04c: zona fuera de la imagen', { zona: { x: 0.9, y: 0.1, ancho: 0.3, alto: 0.1 } }],
    ['zona con ancho 0', { zona: { x: 0.1, y: 0.1, ancho: 0, alto: 0.1 } }],
    ['confianza mayor que 1', { confianza: 1.5 }],
    ['confianza negativa', { confianza: -0.1 }],
    ['descripción de más de 140 caracteres', { descripcion: 'x'.repeat(141) }],
  ])('%s → DATOS_INVALIDOS y no se guarda nada', async (_caso, extra) => {
    const e = escenario();
    const r = await e.crear();
    expect(await codigoDe(e.repo.agregarHallazgosIa(r.id, [IA('f1'), IA('f2', extra)], CONSUMO))).toBe('DATOS_INVALIDOS');
    expect(await e.repo.listarHallazgos(r.id)).toEqual([]);
    expect(await e.repo.obtenerReporte(r.id)).toMatchObject({ llamadas: 0, tokens: 0 });
  });

  it('R04d: una foto de otra inspección, inexistente o sin confirmar → FOTO_NO_CORRESPONDE', async () => {
    const e = escenario();
    e.repo.agregarInspeccion({ id: 'i2', servicioId: 's1', estado: 'cerrada' });
    e.repo.agregarFoto({ id: 'ajena', inspeccionId: 'i2', angulo: 'frontal', ruta: 'i2/x.jpg', estado: 'confirmada' });
    e.repo.agregarFoto({ id: 'subida', inspeccionId: 'i1', angulo: 'capo', ruta: 'i1/c.jpg', estado: 'subida' });
    const r = await e.crear();
    for (const fotoId of ['ajena', 'subida', 'no-existe']) {
      expect(await codigoDe(e.repo.agregarHallazgosIa(r.id, [IA(fotoId)], CONSUMO)), fotoId).toBe('FOTO_NO_CORRESPONDE');
    }
  });

  it('R05: terminar deja borrador_ia con la trazabilidad (sin respuesta cruda) y repetirlo es idempotente', async () => {
    const e = escenario();
    const r = await e.crear();
    const datos = { proveedor: 'prueba', modelo: 'modelo', versionPrompt: 'v1', hash: 'hash', motivoManual: null, parcial: false };
    expect(await e.repo.terminarAnalisis(r.id, datos)).toEqual({ estado: 'borrador_ia', repetida: false });
    expect(await e.repo.terminarAnalisis(r.id, datos)).toEqual({ estado: 'borrador_ia', repetida: true });
    expect(await e.repo.obtenerReporte(r.id)).toMatchObject({ estado: 'borrador_ia', generadoPor: 'ia', proveedor: 'prueba', modelo: 'modelo', versionPrompt: 'v1', hashRespuesta: 'hash' });
  });

  it('terminar con motivo pasa a borrador_manual (y «parcial» solo cuenta con motivo)', async () => {
    const e = escenario();
    const r = await e.crear();
    await e.repo.terminarAnalisis(r.id, { proveedor: 'p', modelo: 'm', versionPrompt: 'v1', hash: null, motivoManual: 'tope_excedido', parcial: true });
    expect(await e.repo.obtenerReporte(r.id)).toMatchObject({ estado: 'borrador_manual', generadoPor: 'manual', motivoManual: 'tope_excedido', analisisParcial: true });
    const otro = escenario();
    const r2 = await otro.crear();
    await otro.repo.terminarAnalisis(r2.id, { proveedor: 'p', modelo: 'm', versionPrompt: 'v1', hash: null, motivoManual: null, parcial: true });
    expect((await otro.repo.obtenerReporte(r2.id))?.analisisParcial).toBe(false);
  });

  it('R05b: después de terminar, la IA ya no agrega hallazgos (REPORTE_NO_ADMITE_CAMBIOS)', async () => {
    const e = escenario();
    const { r } = await borradorIa(e);
    expect(await codigoDe(e.repo.agregarHallazgosIa(r.id, [IA('f2')], CONSUMO))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });
});

describe('R06–R08 · auditoría del conductor y envío', () => {
  it('R06: enviar con hallazgos sin revisar falla con la cantidad que falta', async () => {
    const e = escenario();
    const { r } = await borradorIa(e);
    const err = await falla(e.repo.enviarReporte(r.id, CONDUCTOR));
    expect(err.code).toBe('HALLAZGOS_SIN_REVISAR');
    expect(err.getResponse()).toMatchObject({ pendientes: 1 });
  });

  it('R06e: con un usuario que no es el conductor asignado, es «no existe» (otro conductor, el cliente, vacío o reporte inexistente)', async () => {
    const e = escenario();
    const { r } = await borradorIa(e);
    for (const usuario of [OTRO_CONDUCTOR, CLIENTE, '', null as unknown as string]) {
      expect(await codigoDe(e.repo.enviarReporte(r.id, usuario)), String(usuario)).toBe('REPORTE_NO_ENCONTRADO');
    }
    expect(await codigoDe(e.repo.enviarReporte('no-existe', CONDUCTOR))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('R06b: confirmar se permite, y volver a «propuesto» ya no (un hallazgo revisado no vuelve atrás)', async () => {
    const e = escenario();
    const { hallazgo } = await borradorIa(e);
    await e.repo.auditarHallazgo(hallazgo.id, { estado: 'confirmado' });
    expect((await e.repo.obtenerHallazgo(hallazgo.id))?.estado).toBe('confirmado');
    expect(await codigoDe(e.repo.auditarHallazgo(hallazgo.id, { estado: 'propuesto' as never }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    await e.repo.auditarHallazgo(hallazgo.id, { estado: 'descartado' });
    expect((await e.repo.obtenerHallazgo(hallazgo.id))?.estado).toBe('descartado');
  });

  it('el conductor comenta un hallazgo (también uno de IA, que no lleva autor)', async () => {
    const e = escenario();
    const { hallazgo } = await borradorIa(e);
    await e.repo.auditarHallazgo(hallazgo.id, { comentario: 'nota del conductor' });
    expect(await e.repo.obtenerHallazgo(hallazgo.id)).toMatchObject({ comentario: 'nota del conductor', autorId: null, estado: 'propuesto' });
  });

  it('un hallazgo inexistente es «no existe»', async () => {
    expect(await codigoDe(escenario().repo.auditarHallazgo('no-existe', { estado: 'confirmado' }))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('R06c: el conductor agrega un hallazgo a mano (origen conductor, agregado_a_mano, con su autor)', async () => {
    const e = escenario();
    const { r } = await borradorIa(e);
    const h = await e.repo.agregarHallazgoManual(r.id, { fotoId: 'f1', tipo: 'golpe', zona: null, comentario: 'golpe en el paragolpes', autorId: CONDUCTOR });
    expect(h).toMatchObject({ origen: 'conductor', estado: 'agregado_a_mano', autorId: CONDUCTOR, confianza: null, zona: null, comentario: 'golpe en el paragolpes' });
    expect(await e.repo.listarHallazgos(r.id)).toHaveLength(2);
  });

  it('agregar a mano valida el tipo, la zona, el comentario y la foto', async () => {
    const e = escenario();
    const { r } = await borradorIa(e);
    const base = { fotoId: 'f1', tipo: 'golpe' as const, zona: null, comentario: null, autorId: CONDUCTOR };
    expect(await codigoDe(e.repo.agregarHallazgoManual(r.id, { ...base, tipo: 'incendio' as never }))).toBe('DATOS_INVALIDOS');
    expect(await codigoDe(e.repo.agregarHallazgoManual(r.id, { ...base, zona: { x: 0.9, y: 0, ancho: 0.5, alto: 0.5 } }))).toBe('DATOS_INVALIDOS');
    expect(await codigoDe(e.repo.agregarHallazgoManual(r.id, { ...base, comentario: 'x'.repeat(281) }))).toBe('DATOS_INVALIDOS');
    expect(await codigoDe(e.repo.agregarHallazgoManual(r.id, { ...base, fotoId: 'no-existe' }))).toBe('FOTO_NO_CORRESPONDE');
    expect(await e.repo.listarHallazgos(r.id)).toHaveLength(1);
  });

  it('R07: enviar deja enviado_cliente con quién y cuándo (hora del servidor), y repetirlo es idempotente', async () => {
    const e = escenario();
    const { r, hallazgo } = await borradorIa(e);
    await e.repo.auditarHallazgo(hallazgo.id, { estado: 'confirmado' });
    expect(await e.repo.enviarReporte(r.id, CONDUCTOR)).toEqual({ estado: 'enviado_cliente', repetida: false });
    expect(await e.repo.enviarReporte(r.id, CONDUCTOR)).toEqual({ estado: 'enviado_cliente', repetida: true });
    expect(await e.repo.obtenerReporte(r.id)).toMatchObject({ estado: 'enviado_cliente', revisadoPor: CONDUCTOR, enviadoAt: e.reloj.ahora(), revisadoAt: e.reloj.ahora() });
  });

  it('no se envía un reporte que se está generando (REPORTE_NO_ADMITE_CAMBIOS)', async () => {
    const e = escenario();
    const r = await e.crear();
    expect(await codigoDe(e.repo.enviarReporte(r.id, CONDUCTOR))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('R08: un reporte enviado no se edita (ni el estado ni el comentario de un hallazgo)', async () => {
    const e = escenario();
    const { hallazgo } = await enviado(e);
    expect(await codigoDe(e.repo.auditarHallazgo(hallazgo.id, { estado: 'descartado' }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await codigoDe(e.repo.auditarHallazgo(hallazgo.id, { comentario: 'otro' }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await codigoDe(e.repo.agregarHallazgoManual(hallazgo.reporteId, { fotoId: 'f1', tipo: 'golpe', zona: null, comentario: null, autorId: CONDUCTOR }))).toBe(
      'REPORTE_NO_ADMITE_CAMBIOS',
    );
  });
});

describe('R09–R10 · respuesta del cliente y discrepancia', () => {
  it('R09e: con un usuario que no es el cliente dueño, es «no existe»; y el reporte no cambia', async () => {
    const e = escenario();
    const { r } = await enviado(e);
    for (const usuario of [CONDUCTOR, OTRO_CONDUCTOR, '', null as unknown as string]) {
      expect(await codigoDe(e.repo.responderReporte(r.id, usuario, { ...RESPUESTA, aceptar: true })), String(usuario)).toBe('REPORTE_NO_ENCONTRADO');
    }
    expect((await e.repo.obtenerReporte(r.id))?.estado).toBe('enviado_cliente');
  });

  it('en un borrador el cliente no puede responder (tampoco agregar: es el mismo camino)', async () => {
    const e = escenario();
    const { r } = await borradorIa(e);
    expect(await codigoDe(e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, aceptar: true }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await codigoDe(e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, agregados: [{ fotoId: 'f1', tipo: 'golpe', zona: null, comentario: 'x' }] }))).toBe(
      'REPORTE_NO_ADMITE_CAMBIOS',
    );
  });

  it('R09: rechazar sin indicar nada (ni marcas, ni agregados, ni comentario) falla con DISCREPANCIA_SIN_DETALLE', async () => {
    const e = escenario();
    const { r } = await enviado(e);
    expect(await codigoDe(e.repo.responderReporte(r.id, CLIENTE, RESPUESTA))).toBe('DISCREPANCIA_SIN_DETALLE');
    expect(await codigoDe(e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, comentario: '   ' }))).toBe('DISCREPANCIA_SIN_DETALLE');
    expect((await e.repo.obtenerReporte(r.id))?.estado).toBe('enviado_cliente');
  });

  it('es atómico: si una parte falla (un agregado con foto ajena), las marcas ya aplicadas se deshacen', async () => {
    const e = escenario();
    const { r, hallazgo } = await enviado(e);
    const entrada = {
      ...RESPUESTA,
      marcas: [{ hallazgoId: hallazgo.id, noCoincide: true, comentario: 'no lo veo' }],
      agregados: [{ fotoId: 'no-existe', tipo: 'golpe' as const, zona: null, comentario: null }],
    };
    expect(await codigoDe(e.repo.responderReporte(r.id, CLIENTE, entrada))).toBe('FOTO_NO_CORRESPONDE');
    expect(await e.repo.obtenerHallazgo(hallazgo.id)).toMatchObject({ noCoincide: false, comentarioCliente: null });
    expect(await e.repo.listarHallazgos(r.id)).toHaveLength(1);
    expect((await e.repo.obtenerReporte(r.id))?.estado).toBe('enviado_cliente');
  });

  it('R10: rechazar con una marca → con_discrepancia, ronda 1, comentario y hora del servidor; repetirlo es idempotente', async () => {
    const e = escenario();
    const { r, hallazgo } = await enviado(e);
    const entrada = { ...RESPUESTA, comentario: 'No coincide el rayón', marcas: [{ hallazgoId: hallazgo.id, noCoincide: true, comentario: 'No lo veo' }] };
    expect(await e.repo.responderReporte(r.id, CLIENTE, entrada)).toEqual({ resultado: 'con_discrepancia', repetida: false, conCorrecciones: true });
    expect(await e.repo.responderReporte(r.id, CLIENTE, entrada)).toEqual({ resultado: 'con_discrepancia', repetida: true, conCorrecciones: true });
    expect(await e.repo.obtenerReporte(r.id)).toMatchObject({ estado: 'con_discrepancia', ronda: 1, escaladoAt: null, comentarioCliente: 'No coincide el rayón', respondidoPor: CLIENTE, respondidoAt: e.reloj.ahora(), conCorrecciones: true });
    expect(await e.repo.obtenerHallazgo(hallazgo.id)).toMatchObject({ noCoincide: true, comentarioCliente: 'No lo veo' });
  });

  it('R10c: rechazar solo con un comentario general es válido', async () => {
    const e = escenario();
    const { r } = await enviado(e);
    await e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, comentario: 'Solo un comentario general' });
    expect(await e.repo.obtenerReporte(r.id)).toMatchObject({ estado: 'con_discrepancia', comentarioCliente: 'Solo un comentario general' });
  });

  it('el comentario general se recorta y se sanea (máximo 500)', async () => {
    const e = escenario();
    const { r } = await enviado(e);
    expect(await codigoDe(e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, comentario: 'x'.repeat(501) }))).toBe('DATOS_INVALIDOS');
  });

  it('al llegar al máximo de rondas queda escalado a administración (escalado_at)', async () => {
    const e = escenario();
    const { r } = await enviado(e);
    await e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, comentario: 'no', maxRondas: 1 });
    expect((await e.repo.obtenerReporte(r.id))?.escaladoAt).toEqual(e.reloj.ahora());
  });

  it('una marca sobre un hallazgo propuesto o descartado se ignora (solo se marca lo confirmado o agregado a mano)', async () => {
    const e = escenario();
    const { r } = await borradorIa(e);
    const [h] = await e.repo.listarHallazgos(r.id);
    await e.repo.auditarHallazgo(h!.id, { estado: 'descartado' });
    await e.repo.agregarHallazgoManual(r.id, { fotoId: 'f2', tipo: 'golpe', zona: null, comentario: null, autorId: CONDUCTOR });
    await e.repo.enviarReporte(r.id, CONDUCTOR);
    await e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, comentario: 'no', marcas: [{ hallazgoId: h!.id, noCoincide: true, comentario: 'x' }] });
    expect(await e.repo.obtenerHallazgo(h!.id)).toMatchObject({ noCoincide: false, comentarioCliente: null });
  });
});

describe('R11–R12 · ajustar una discrepancia (versión nueva)', () => {
  async function conDiscrepancia(e: ReturnType<typeof escenario>) {
    const { r, hallazgo } = await borradorIa(e);
    await e.repo.auditarHallazgo(hallazgo.id, { estado: 'confirmado', comentario: 'nota del conductor' });
    await e.repo.agregarHallazgoManual(r.id, { fotoId: 'f1', tipo: 'golpe', zona: null, comentario: 'golpe en el paragolpes', autorId: CONDUCTOR });
    const descartado = await e.repo.agregarHallazgoManual(r.id, { fotoId: 'f2', tipo: 'abolladura', zona: null, comentario: null, autorId: CONDUCTOR });
    await e.repo.auditarHallazgo(descartado.id, { estado: 'descartado' });
    await e.repo.enviarReporte(r.id, CONDUCTOR);
    await e.repo.responderReporte(r.id, CLIENTE, {
      ...RESPUESTA,
      comentario: 'No coincide el rayón',
      marcas: [{ hallazgoId: hallazgo.id, noCoincide: true, comentario: 'No lo veo' }],
      agregados: [{ fotoId: 'f2', tipo: 'abolladura', zona: null, comentario: 'falta esta' }],
    });
    return { r, hallazgo };
  }

  it('R11a: con un usuario que no es el conductor asignado, es «no existe»; y el reporte sigue con discrepancia', async () => {
    const e = escenario();
    const { r } = await conDiscrepancia(e);
    for (const usuario of [OTRO_CONDUCTOR, CLIENTE]) expect(await codigoDe(e.repo.ajustarReporte(r.id, usuario)), usuario).toBe('REPORTE_NO_ENCONTRADO');
    expect((await e.repo.obtenerReporte(r.id))?.estado).toBe('con_discrepancia');
  });

  it('R11: la versión anterior queda «reemplazado» y nace la siguiente como borrador_manual (ajuste_discrepancia), sin IA y con la ronda', async () => {
    const e = escenario();
    const { r } = await conDiscrepancia(e);
    const res = await e.repo.ajustarReporte(r.id, CONDUCTOR);
    expect(res.repetida).toBe(false);
    expect((await e.repo.obtenerReporte(r.id))?.estado).toBe('reemplazado');
    expect(await e.repo.obtenerReporte(res.reporteId)).toMatchObject({ version: 2, estado: 'borrador_manual', generadoPor: 'manual', motivoManual: 'ajuste_discrepancia', ronda: 1, llamadas: 0, tokens: 0 });
    expect((await e.repo.obtenerReporteVigente('s1'))?.id).toBe(res.reporteId);
  });

  it('R11: copia los hallazgos que NO se descartaron; lo marcado o agregado por el cliente vuelve a «propuesto»', async () => {
    const e = escenario();
    const { r } = await conDiscrepancia(e);
    const { reporteId } = await e.repo.ajustarReporte(r.id, CONDUCTOR);
    const nuevos = await e.repo.listarHallazgos(reporteId);
    expect(nuevos).toHaveLength(3); // el descartado no se copia
    expect(nuevos.find((h) => h.origen === 'ia')).toMatchObject({ estado: 'propuesto', noCoincide: true, comentarioCliente: 'No lo veo', comentario: 'nota del conductor' });
    expect(nuevos.find((h) => h.origen === 'cliente')).toMatchObject({ estado: 'propuesto' });
    expect(nuevos.find((h) => h.origen === 'conductor')).toMatchObject({ estado: 'agregado_a_mano', comentario: 'golpe en el paragolpes' });
    // La versión anterior conserva su historial completo.
    expect(await e.repo.listarHallazgos(r.id)).toHaveLength(4);
  });

  it('R11: ajustar dos veces es idempotente (devuelve la misma versión nueva)', async () => {
    const e = escenario();
    const { r } = await conDiscrepancia(e);
    const a = await e.repo.ajustarReporte(r.id, CONDUCTOR);
    const b = await e.repo.ajustarReporte(r.id, CONDUCTOR);
    expect(b).toEqual({ reporteId: a.reporteId, repetida: true });
    expect(await e.repo.listarReportesDeInspeccion('i1')).toHaveLength(2);
  });

  it('R11b: una versión nueva solo nace desde con_discrepancia (ajustar la versión 2, que es un borrador, falla)', async () => {
    const e = escenario();
    const { r } = await conDiscrepancia(e);
    const { reporteId } = await e.repo.ajustarReporte(r.id, CONDUCTOR);
    expect(await codigoDe(e.repo.ajustarReporte(reporteId, CONDUCTOR))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('R11c: la versión nueva no admite hallazgos de IA', async () => {
    const e = escenario();
    const { r } = await conDiscrepancia(e);
    const { reporteId } = await e.repo.ajustarReporte(r.id, CONDUCTOR);
    expect(await codigoDe(e.repo.agregarHallazgosIa(reporteId, [IA('f1')], CONSUMO))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('R12: enviar la versión 2 con hallazgos sin revisar falla; revisados, se envía y limpia las marcas del cliente', async () => {
    const e = escenario();
    const { r } = await conDiscrepancia(e);
    const { reporteId } = await e.repo.ajustarReporte(r.id, CONDUCTOR);
    expect(await codigoDe(e.repo.enviarReporte(reporteId, CONDUCTOR))).toBe('HALLAZGOS_SIN_REVISAR');
    for (const h of (await e.repo.listarHallazgos(reporteId)).filter((x) => x.estado === 'propuesto')) await e.repo.auditarHallazgo(h.id, { estado: 'descartado' });
    expect((await e.repo.enviarReporte(reporteId, CONDUCTOR)).estado).toBe('enviado_cliente');
    for (const h of await e.repo.listarHallazgos(reporteId)) expect(h, h.origen).toMatchObject({ noCoincide: false, comentarioCliente: null });
  });
});

describe('R13–R15 · aceptar y estado terminal', () => {
  async function aceptado(e: ReturnType<typeof escenario>, comentario: string | null = 'Todo bien') {
    const { r } = await enviado(e);
    const res = await e.repo.responderReporte(r.id, CLIENTE, {
      ...RESPUESTA,
      aceptar: true,
      comentario,
      agregados: comentario ? [{ fotoId: 'f2', tipo: 'abolladura' as const, zona: null, comentario: 'Abolladura trasera' }] : [],
    });
    return { r, res };
  }

  it('R13: aceptar con una corrección → aceptado con hora del servidor, usuario y comentario; el agregado es origen cliente', async () => {
    const e = escenario();
    const { r, res } = await aceptado(e);
    expect(res).toEqual({ resultado: 'aceptado', repetida: false, conCorrecciones: true });
    expect(await e.repo.obtenerReporte(r.id)).toMatchObject({ estado: 'aceptado', respondidoPor: CLIENTE, respondidoAt: e.reloj.ahora(), comentarioCliente: 'Todo bien', conCorrecciones: true });
    expect((await e.repo.listarHallazgos(r.id)).filter((h) => h.origen === 'cliente')).toEqual([
      expect.objectContaining({ estado: 'agregado_a_mano', comentario: 'Abolladura trasera', autorId: CLIENTE, confianza: null }),
    ]);
  });

  it('R13: aceptar dos veces responde igual y NO cambia la hora', async () => {
    const e = escenario();
    const { r } = await aceptado(e);
    const hora = (await e.repo.obtenerReporte(r.id))?.respondidoAt;
    e.reloj.avanzar(HORA);
    expect(await e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, aceptar: true })).toEqual({ resultado: 'aceptado', repetida: true, conCorrecciones: true });
    expect((await e.repo.obtenerReporte(r.id))?.respondidoAt).toEqual(hora);
  });

  it('R13c: aceptar sin comentario ni correcciones → conCorrecciones false y sin comentario', async () => {
    const e = escenario();
    const { r, res } = await aceptado(e, null);
    expect(res).toMatchObject({ resultado: 'aceptado', conCorrecciones: false });
    expect(await e.repo.obtenerReporte(r.id)).toMatchObject({ comentarioCliente: null, conCorrecciones: false });
  });

  it('R14: aceptado es terminal: nada se puede editar, agregar, enviar, ajustar ni responder de nuevo', async () => {
    const e = escenario();
    const { r } = await aceptado(e);
    const [h] = await e.repo.listarHallazgos(r.id);
    expect(await codigoDe(e.repo.auditarHallazgo(h!.id, { estado: 'descartado' }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await codigoDe(e.repo.auditarHallazgo(h!.id, { comentario: 'tarde' }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await codigoDe(e.repo.agregarHallazgoManual(r.id, { fotoId: 'f1', tipo: 'golpe', zona: null, comentario: null, autorId: CONDUCTOR }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await codigoDe(e.repo.enviarReporte(r.id, CONDUCTOR))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await codigoDe(e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, comentario: 'rechazo tardío' }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await codigoDe(e.repo.agregarHallazgosIa(r.id, [IA('f1')], CONSUMO))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('R14c: de un reporte aceptado no nace una versión nueva', async () => {
    const e = escenario();
    const { r } = await aceptado(e);
    expect(await codigoDe(e.repo.ajustarReporte(r.id, CONDUCTOR))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect(await e.repo.listarReportesDeInspeccion('i1')).toHaveLength(1);
  });

  it('R15: marcar el aviso como visto se permite UNA vez, incluso en un reporte aceptado; la segunda falla', async () => {
    const e = escenario();
    const { r } = await aceptado(e);
    await e.repo.marcarVisto(r.id);
    expect((await e.repo.obtenerReporte(r.id))?.vistoConductorAt).toEqual(e.reloj.ahora());
    e.reloj.avanzar(HORA);
    expect(await codigoDe(e.repo.marcarVisto(r.id))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    expect((await e.repo.obtenerReporte(r.id))?.vistoConductorAt).toEqual(new Date(e.reloj.ms - HORA));
  });
});

describe('listas para las pantallas', () => {
  it('pendientes del cliente: solo reportes enviados de SUS servicios', async () => {
    const e = escenario();
    expect(await e.repo.listarPendientesCliente(CLIENTE)).toEqual([]);
    const { r } = await enviado(e);
    expect(await e.repo.listarPendientesCliente(CLIENTE)).toEqual([{ servicioId: 's1', reporteId: r.id, version: 1, enviadoAt: e.reloj.ahora() }]);
    expect(await e.repo.listarPendientesCliente('u-otro-cliente')).toEqual([]);
    await e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, aceptar: true });
    expect(await e.repo.listarPendientesCliente(CLIENTE)).toEqual([]);
  });

  it('avisos del conductor: respuestas del cliente sin ver; desaparecen al marcarlas vistas y con la versión nueva', async () => {
    const e = escenario();
    const { r } = await enviado(e);
    expect(await e.repo.listarAvisosConductor(CONDUCTOR)).toEqual([]);
    await e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, comentario: 'no coincide' });
    expect(await e.repo.listarAvisosConductor(CONDUCTOR)).toEqual([
      { servicioId: 's1', reporteId: r.id, version: 1, estado: 'con_discrepancia', conCorrecciones: true, respondidoAt: e.reloj.ahora(), escalado: false },
    ]);
    expect(await e.repo.listarAvisosConductor(OTRO_CONDUCTOR)).toEqual([]);
    await e.repo.ajustarReporte(r.id, CONDUCTOR);
    expect(await e.repo.listarAvisosConductor(CONDUCTOR)).toEqual([]);
  });

  it('avisos: un aviso visto no vuelve a salir', async () => {
    const e = escenario();
    const { r } = await enviado(e);
    await e.repo.responderReporte(r.id, CLIENTE, { ...RESPUESTA, aceptar: true });
    expect(await e.repo.listarAvisosConductor(CONDUCTOR)).toHaveLength(1);
    await e.repo.marcarVisto(r.id);
    expect(await e.repo.listarAvisosConductor(CONDUCTOR)).toEqual([]);
  });

  it('listarGenerandoReclamables: los que se generan sin reclamo vigente (sin reclamar, liberados o con el reclamo caducado)', async () => {
    const e = escenario();
    const r = await e.crear();
    expect(await e.repo.listarGenerandoReclamables(300)).toEqual([r.id]);
    await e.repo.reclamarReporte(r.id, 3, 300);
    expect(await e.repo.listarGenerandoReclamables(300)).toEqual([]);
    e.reloj.avanzar(301_000);
    expect(await e.repo.listarGenerandoReclamables(300)).toEqual([r.id]);
    await e.repo.reclamarReporte(r.id, 3, 300);
    await e.repo.liberarReclamo(r.id);
    expect(await e.repo.listarGenerandoReclamables(300)).toEqual([r.id]);
  });

  it('sumarTokensDelMes: suma solo los reportes creados en el mes del reloj', async () => {
    const e = escenario();
    const r = await e.crear();
    await e.repo.agregarHallazgosIa(r.id, [], { llamadas: 1, tokens: 7000, lotes: 1 });
    expect(await e.repo.sumarTokensDelMes()).toBe(7000);
    e.reloj.avanzar(40 * 24 * HORA);
    expect(await e.repo.sumarTokensDelMes()).toBe(0);
  });
});

describe('utilidades de prueba', () => {
  it('fallarEn fuerza un error en un método y registra las llamadas', async () => {
    const e = escenario();
    e.repo.fallarEn('obtenerReporte', new Error('boom'));
    await expect(e.repo.obtenerReporte('x')).rejects.toThrow('boom');
    e.repo.fallarEn('obtenerReporte', null);
    expect(await e.repo.obtenerReporte('x')).toBeNull();
    expect(e.repo.llamadas.filter((m) => m === 'obtenerReporte')).toHaveLength(2);
  });

  it('devuelve copias: modificar lo recibido no cambia lo guardado', async () => {
    const e = escenario();
    const r = await e.crear();
    (r as { estado: string }).estado = 'aceptado';
    expect((await e.repo.obtenerReporte(r.id))?.estado).toBe('generando');
  });
});
