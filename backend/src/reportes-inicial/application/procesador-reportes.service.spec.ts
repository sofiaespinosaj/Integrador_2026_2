import { PLANTILLA_ANGULOS } from '../../inspecciones/domain/plantilla-angulos.js';
import { LIMITES_REPORTE, resolverLimites, type LimitesReporte } from '../domain/limites.js';
import { DetectorDanosSimulado, type RespuestaSimulada } from '../infrastructure/detector-danos.simulado.js';
import { LectorFotosEnMemoria } from '../testing/lector-fotos-en-memoria.js';
import { ReportesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import { DetectorDanos, type EntradaDetector, type SalidaDetector } from './detector-danos.js';
import { ProcesadorReportes } from './procesador-reportes.service.js';

// HU15 · T09 · RH15-04…RH15-10, RH15-53, RH15-55. El procesador del análisis: asíncrono, reclamado en la base (solo uno procesa y cobra),
// por lotes, con topes de costo, reintentos limitados y SIN bloquear nunca el servicio: si la IA no puede, el reporte pasa a modo manual.
const VERSION_PROMPT = 'danos-test';
const TOKENS = 1000;

const ok = (...hallazgos: unknown[]): SalidaDetector => ({ ok: true, textoRespuesta: JSON.stringify({ hallazgos }), tokens: TOKENS });
const fallo = (causa: 'tiempo_agotado' | 'error_proveedor' | 'limite_tasa' | 'respuesta_vacia' | 'apagado'): SalidaDetector => ({ ok: false, causa });
const hallazgo = (foto: string, extra: Record<string, unknown> = {}) => ({ foto, tipo: 'rayon', celda: 'top-left', confianza: 0.8, descripcion: 'rayón', ...extra });

interface Opciones {
  fotos?: number;
  guion?: RespuestaSimulada[] | RespuestaSimulada;
  detector?: DetectorDanos;
  limites?: LimitesReporte;
  alertaMensualUsd?: number;
  precioUsdPorMillon?: number;
}

function montar(opciones: Opciones = {}) {
  const repo = new ReportesRepositorioMemoria(() => new Date('2026-10-16T08:00:00.000Z'));
  repo.agregarServicio({ id: 's1', estado: 'inspeccion_inicial', conductorUserId: 'u-cond', clienteUserId: 'u-cli' });
  repo.agregarInspeccion({ id: 'i1', servicioId: 's1', estado: 'cerrada' });
  PLANTILLA_ANGULOS.slice(0, opciones.fotos ?? 13).forEach((a, i) =>
    repo.agregarFoto({ id: `f${i + 1}`, inspeccionId: 'i1', angulo: a.id, ruta: `i1/${a.id}.jpg`, estado: 'confirmada' }),
  );
  const detector = opciones.detector ?? new DetectorDanosSimulado(opciones.guion);
  const lector = new LectorFotosEnMemoria();
  const logs: string[] = [];
  const fabricar = () =>
    new ProcesadorReportes(
      repo,
      detector,
      lector,
      { limites: opciones.limites ?? LIMITES_REPORTE, versionPrompt: VERSION_PROMPT, alertaMensualUsd: opciones.alertaMensualUsd, precioUsdPorMillon: opciones.precioUsdPorMillon },
      { warn: (m: string) => void logs.push(m) },
    );
  const procesador = fabricar();
  const crear = async (inspeccionId = 'i1', iaActiva = true) => (await repo.crearReporte(inspeccionId, iaActiva)).reporte.id;
  const simulado = detector as DetectorDanosSimulado;
  return { repo, detector: simulado, lector, logs, procesador, fabricar, crear };
}

const hallazgosDe = async (m: ReturnType<typeof montar>, id: string) => m.repo.listarHallazgos(id);

describe('camino feliz: 13 fotos en 3 lotes', () => {
  it('llama al detector una vez por lote (5, 5 y 3 fotos), con alias F1…F5 y los ángulos de la plantilla', async () => {
    const m = montar({ guion: ok() });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('terminado');
    expect(m.detector.llamadas.map((l) => l.aliases.length)).toEqual([5, 5, 3]);
    expect(m.detector.llamadas[0]).toEqual({
      aliases: ['F1', 'F2', 'F3', 'F4', 'F5'],
      angulos: ['frontal', 'trasera', 'lateral_izquierdo', 'lateral_derecho', 'capo'],
      versionPrompt: VERSION_PROMPT,
    });
  });

  it('traduce el alias del modelo a la foto real de cada lote y deja los hallazgos «propuesto» con su origen ia', async () => {
    const m = montar({ guion: (_e, n) => ok(hallazgo('F1', { descripcion: `lote ${n}` })) });
    const id = await m.crear();
    await m.procesador.procesar(id);
    const hallazgos = await hallazgosDe(m, id);
    expect(hallazgos.map((h) => h.fotoId)).toEqual(['f1', 'f6', 'f11']);
    expect(hallazgos.every((h) => h.origen === 'ia' && h.estado === 'propuesto')).toBe(true);
  });

  it('termina en borrador_ia con la trazabilidad (proveedor, modelo, versión del prompt y solo el HASH de las respuestas)', async () => {
    const m = montar({ guion: ok(hallazgo('F1')) });
    const id = await m.crear();
    await m.procesador.procesar(id);
    const r = await m.repo.obtenerReporte(id);
    expect(r).toMatchObject({ estado: 'borrador_ia', generadoPor: 'ia', motivoManual: null, proveedor: 'simulado', modelo: 'simulado-v1', versionPrompt: VERSION_PROMPT });
    expect(r?.hashRespuesta).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(r)).not.toContain('hallazgos'); // la respuesta cruda no se guarda
  });

  it('suma los tokens REALES que informa el proveedor, las llamadas y los lotes completados', async () => {
    const m = montar({ guion: ok() });
    const id = await m.crear();
    await m.procesador.procesar(id);
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ llamadas: 3, tokens: 3 * TOKENS, lotesCompletados: 3, intentos: 1 });
  });

  it('cero hallazgos es un resultado válido: borrador_ia sin hallazgos', async () => {
    const m = montar({ guion: ok() });
    const id = await m.crear();
    await m.procesador.procesar(id);
    expect(await hallazgosDe(m, id)).toEqual([]);
    expect((await m.repo.obtenerReporte(id))?.estado).toBe('borrador_ia');
  });

  it('lo que el modelo devuelve fuera del esquema se descarta y se registra solo un CONTEO', async () => {
    const m = montar({ guion: ok(hallazgo('F1'), hallazgo('F1', { tipo: 'incendio' }), hallazgo('F9')) });
    const id = await m.crear();
    await m.procesador.procesar(id);
    expect(await hallazgosDe(m, id)).toHaveLength(3); // uno válido por lote
    expect(m.logs.filter((l) => l.startsWith('REPORTE_HALLAZGOS_DESCARTADOS'))).toEqual(Array(3).fill('REPORTE_HALLAZGOS_DESCARTADOS n=2 foto=1 tipo=1 confianza=0 forma=0 duplicado=0 tope=0'));
  });

  it('registra los hallazgos conservados SIN ubicación (celda ausente o inválida) como un conteo, sin contenido', async () => {
    const m = montar({ guion: ok(hallazgo('F1'), hallazgo('F2', { celda: 'middle' }), hallazgo('F3', { celda: undefined })) });
    const id = await m.crear();
    await m.procesador.procesar(id);
    expect(await hallazgosDe(m, id)).toHaveLength(9);
    expect(m.logs.filter((l) => l.startsWith('REPORTE_UBICACIONES_IGNORADAS'))).toEqual(Array(3).fill('REPORTE_UBICACIONES_IGNORADAS n=2'));
    expect(m.logs.some((l) => l.startsWith('REPORTE_HALLAZGOS_DESCARTADOS'))).toBe(false);
  });

  it('registra los tokens del prompt y el total de cada llamada (RH15-80); sin prompt_tokens, solo el total', async () => {
    const con = montar({ guion: () => ({ ok: true, textoRespuesta: '{"hallazgos":[]}', tokens: TOKENS, tokensPrompt: 800 }) });
    await con.procesador.procesar(await con.crear());
    expect(con.logs.filter((l) => l.startsWith('REPORTE_USO'))).toEqual(Array(3).fill('REPORTE_USO prompt=800 total=1000'));

    const sin = montar({ guion: ok() });
    await sin.procesador.procesar(await sin.crear());
    expect(sin.logs.filter((l) => l.startsWith('REPORTE_USO'))).toEqual(Array(3).fill('REPORTE_USO total=1000'));
  });

  it('los registros nuevos son solo códigos y números: ni descripciones, ni tipos, ni ids, ni texto del modelo', async () => {
    const m = montar({ guion: ok(hallazgo('F1', { descripcion: 'texto-secreto-del-modelo' }), hallazgo('F9'), hallazgo('F2', { celda: 'nada' })) });
    await m.procesador.procesar(await m.crear());
    for (const l of m.logs) expect(l, l).toMatch(/^[A-Z_]+( [a-z_]+=\d+)*$/);
    expect(m.logs.join('\n')).not.toMatch(/secreto|rayon|rayón|f\d+-|i1/);
  });

  it('un reporte que no se está generando (o que no existe) se ignora sin llamar a nadie', async () => {
    const m = montar({ guion: ok() });
    const manual = await m.crear('i1', false);
    expect(await m.procesador.procesar(manual)).toBe('ignorado');
    expect(await m.procesador.procesar('no-existe')).toBe('ignorado');
    expect(m.detector.llamadas).toEqual([]);
  });
});

describe('IA apagada (RH15-53): nunca se llama a nadie', () => {
  it('con el detector apagado el reporte pasa a borrador_manual (ia_apagada) y el detector no se toca', async () => {
    const m = montar({ guion: ok(), detector: new DetectorDanosSimulado(ok(), false) });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ estado: 'borrador_manual', motivoManual: 'ia_apagada' });
    expect((m.detector as DetectorDanosSimulado).llamadas).toEqual([]);
  });

  it('si el detector responde «apagado» a mitad de camino, pasa a manual sin reintentar', async () => {
    const m = montar({ guion: fallo('apagado') });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect((await m.repo.obtenerReporte(id))?.motivoManual).toBe('ia_apagada');
    expect(m.detector.llamadas).toHaveLength(1);
  });
});

describe('reclamo en la base: solo uno procesa y cobra (RH15-05)', () => {
  it('dos procesadores sobre el mismo reporte: solo uno llama al detector', async () => {
    const m = montar({ guion: ok() });
    const otro = m.fabricar();
    const id = await m.crear();
    const resultados = await Promise.all([m.procesador.procesar(id), otro.procesar(id)]);
    expect([...resultados].sort()).toEqual(['no_reclamado', 'terminado']);
    expect(m.detector.llamadas).toHaveLength(3); // y no 6: no se cobra dos veces
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ llamadas: 3, intentos: 1 });
  });

  it('encolar dos veces el mismo reporte lo procesa una sola vez (en este proceso)', async () => {
    const m = montar({ guion: ok() });
    const id = await m.crear();
    m.procesador.encolar(id);
    m.procesador.encolar(id);
    await m.procesador.esperarTodo();
    expect(m.detector.llamadas).toHaveLength(3);
  });
});

describe('fallos del proveedor: reintentos limitados y modo manual (RH15-06, RH15-07)', () => {
  it('IA caída: reintenta hasta 3 intentos y pasa a borrador_manual (fallo_proveedor); el servicio no se bloquea', async () => {
    const m = montar({ guion: fallo('error_proveedor') });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('reintentar');
    expect((await m.repo.obtenerReporte(id))?.reclamadoAt).toBeNull(); // liberado: el siguiente barrido lo retoma enseguida
    expect(await m.procesador.procesar(id)).toBe('reintentar');
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ estado: 'borrador_manual', generadoPor: 'manual', motivoManual: 'fallo_proveedor', intentos: 3, analisisParcial: false, llamadas: 3 });
    expect(await m.procesador.procesar(id)).toBe('ignorado');
  });

  it.each([
    ['tiempo agotado', fallo('tiempo_agotado'), 'tiempo_agotado'],
    ['respuesta vacía del proveedor', fallo('respuesta_vacia'), 'salida_invalida'],
    ['límite de tasa', fallo('limite_tasa'), 'fallo_proveedor'],
    ['texto que no es JSON', { ok: true, textoRespuesta: 'No veo ningún daño.', tokens: TOKENS } as SalidaDetector, 'salida_invalida'],
    ['texto vacío', { ok: true, textoRespuesta: '   ', tokens: TOKENS } as SalidaDetector, 'salida_invalida'],
  ])('%s → al agotar los intentos, el motivo es %s', async (_caso, respuesta, motivo) => {
    const m = montar({ guion: respuesta });
    const id = await m.crear();
    await m.procesador.procesar(id);
    await m.procesador.procesar(id);
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect((await m.repo.obtenerReporte(id))?.motivoManual).toBe(motivo);
  });

  it('una excepción del detector (no solo un fallo informado) cuenta como error del proveedor', async () => {
    const m = montar({
      guion: () => {
        throw new Error('boom');
      },
    });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('reintentar');
    expect((await m.repo.obtenerReporte(id))?.llamadas).toBe(1);
  });

  it('un lote que falla suma la llamada (y los tokens que informe) pero no el lote', async () => {
    const m = montar({ guion: [{ ok: false, causa: 'error_proveedor', tokens: 300 }] });
    const id = await m.crear();
    await m.procesador.procesar(id);
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ llamadas: 1, tokens: 300, lotesCompletados: 0 });
  });

  it('un lote que falla en el medio: el reintento retoma SOLO los lotes que faltan, sin duplicar hallazgos', async () => {
    // lote 1 bien · lote 2 falla · (reintento) lote 2 bien · lote 3 bien
    const m = montar({ guion: [ok(hallazgo('F1')), fallo('error_proveedor'), ok(hallazgo('F1')), ok(hallazgo('F1'))] });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('reintentar');
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ lotesCompletados: 1, llamadas: 2 });
    expect((await hallazgosDe(m, id)).map((h) => h.fotoId)).toEqual(['f1']);

    expect(await m.procesador.procesar(id)).toBe('terminado');
    expect(m.detector.llamadas).toHaveLength(4);
    expect(m.detector.llamadas[2]).toEqual(m.detector.llamadas[1]); // el reintento pidió el MISMO lote 2
    expect(m.detector.llamadas[3]!.aliases).toHaveLength(3); // y después el lote 3
    expect((await hallazgosDe(m, id)).map((h) => h.fotoId)).toEqual(['f1', 'f6', 'f11']);
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ estado: 'borrador_ia', lotesCompletados: 3, llamadas: 4, intentos: 2 });
  });

  it('intentos agotados con lotes buenos: pasa a manual CONSERVANDO lo detectado y marcado como análisis parcial', async () => {
    const m = montar({ guion: [ok(hallazgo('F1')), fallo('error_proveedor')] });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('reintentar');
    expect(await m.procesador.procesar(id)).toBe('reintentar');
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ estado: 'borrador_manual', motivoManual: 'fallo_proveedor', analisisParcial: true });
    expect(await hallazgosDe(m, id)).toHaveLength(1);
  });

  it('si no se puede leer una foto no se llama al proveedor ni se cuenta una llamada; al agotar los intentos pasa a manual', async () => {
    const m = montar({ guion: ok() });
    m.lector.fallarEn(new Error('storage caído'));
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('reintentar');
    expect(await m.procesador.procesar(id)).toBe('reintentar');
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect(m.detector.llamadas).toEqual([]);
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ llamadas: 0, motivoManual: 'fallo_proveedor' });
  });

  it('un error inesperado de la base libera el reclamo y se propaga (para que un barrido lo retome)', async () => {
    const m = montar({ guion: ok() });
    const id = await m.crear();
    m.repo.fallarEn('listarFotosConfirmadas', new Error('base caída'));
    await expect(m.procesador.procesar(id)).rejects.toThrow('base caída');
    expect((await m.repo.obtenerReporte(id))?.reclamadoAt).toBeNull();
  });
});

describe('topes de costo (RH15-09)', () => {
  it('tope de llamadas: con 2 permitidas, el tercer lote no se llama y pasa a manual (tope_excedido, parcial)', async () => {
    const m = montar({ guion: ok(hallazgo('F1')), limites: resolverLimites({ DANOS_MAX_LLAMADAS: '2' }) });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect(m.detector.llamadas).toHaveLength(2);
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ estado: 'borrador_manual', motivoManual: 'tope_excedido', analisisParcial: true, llamadas: 2 });
    expect(await hallazgosDe(m, id)).toHaveLength(2);
  });

  it('tope de tokens: el estimado de peor caso del siguiente lote más lo ya gastado de verdad no puede pasar el tope', async () => {
    // 1.er lote de 5 fotos: estimado 8 720 ≤ 10 000, gasta 5 000 reales; 2.º lote: 5 000 + 8 720 > 10 000 → no se llama.
    const m = montar({ guion: [{ ok: true, textoRespuesta: '{"hallazgos":[]}', tokens: 5000 }], limites: resolverLimites({ DANOS_MAX_TOKENS: '10000' }) });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect(m.detector.llamadas).toHaveLength(1);
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ motivoManual: 'tope_excedido', analisisParcial: true, tokens: 5000 });
  });

  it('un tope que no deja ni la primera llamada: manual de inmediato, no parcial y sin llamar a nadie', async () => {
    const m = montar({ guion: ok(), limites: resolverLimites({ DANOS_MAX_TOKENS: '1000' }) });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect(m.detector.llamadas).toEqual([]);
    expect(await m.repo.obtenerReporte(id)).toMatchObject({ motivoManual: 'tope_excedido', analisisParcial: false });
  });

  it('el reintento también respeta el tope (cada reintento gasta del mismo cupo)', async () => {
    const m = montar({ guion: fallo('error_proveedor'), limites: resolverLimites({ DANOS_MAX_LLAMADAS: '2' }) });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('reintentar');
    expect(await m.procesador.procesar(id)).toBe('reintentar');
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect(m.detector.llamadas).toHaveLength(2); // el tercer intento ya no llamó
    expect((await m.repo.obtenerReporte(id))?.motivoManual).toBe('tope_excedido');
  });
});

describe('alerta mensual de gasto (RH15-10)', () => {
  async function conGastoPrevio(tokens: number, opciones: Opciones) {
    const m = montar({ guion: ok(), ...opciones });
    m.repo.agregarServicio({ id: 's2', estado: 'inspeccion_inicial', conductorUserId: 'u-cond2', clienteUserId: 'u-cli2' });
    m.repo.agregarInspeccion({ id: 'i2', servicioId: 's2', estado: 'cerrada' });
    const previo = await m.crear('i2');
    await m.repo.agregarHallazgosIa(previo, [], { llamadas: 1, tokens, lotes: 1 });
    return { m, id: await m.crear('i1') };
  }

  it('al superar el gasto mensual: manual (tope_excedido), sin llamar a nadie y con un aviso que trae SOLO el total', async () => {
    const { m, id } = await conGastoPrevio(10_000_000, { alertaMensualUsd: 1, precioUsdPorMillon: 0.3 }); // 10 M tokens = US$3
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect(m.detector.llamadas).toEqual([]);
    expect((await m.repo.obtenerReporte(id))?.motivoManual).toBe('tope_excedido');
    expect(m.logs).toEqual(['DANOS_ALERTA_MENSUAL gasto_usd=3.00']);
    expect(m.logs.join(' ')).not.toContain(id);
  });

  it('por debajo del umbral, o sin alerta configurada, procesa normal', async () => {
    const debajo = await conGastoPrevio(1_000_000, { alertaMensualUsd: 1, precioUsdPorMillon: 0.3 }); // US$0,30
    expect(await debajo.m.procesador.procesar(debajo.id)).toBe('terminado');
    const sinAlerta = await conGastoPrevio(10_000_000, {});
    expect(await sinAlerta.m.procesador.procesar(sinAlerta.id)).toBe('terminado');
    const mediaAlerta = await conGastoPrevio(10_000_000, { alertaMensualUsd: 1 }); // sin precio no hay cuenta
    expect(await mediaAlerta.m.procesador.procesar(mediaAlerta.id)).toBe('terminado');
  });
});

describe('concurrencia, barrido y reclamo', () => {
  class DetectorConPuerta extends DetectorDanos {
    readonly activo = true;
    readonly identidad = { proveedor: 'p', modelo: 'm' };
    enVuelo = 0;
    maximo = 0;
    llamadas = 0;
    private readonly puertas: Array<() => void> = [];
    async detectar(_entrada: EntradaDetector): Promise<SalidaDetector> {
      this.llamadas += 1;
      this.enVuelo += 1;
      this.maximo = Math.max(this.maximo, this.enVuelo);
      await new Promise<void>((abrir) => this.puertas.push(abrir));
      this.enVuelo -= 1;
      return { ok: true, textoRespuesta: '{"hallazgos":[]}', tokens: 100 };
    }
    abrirTodas() {
      this.puertas.splice(0).forEach((abrir) => abrir());
    }
  }

  it('como mucho 2 análisis a la vez por instancia; el tercero espera su turno y al final todos terminan', async () => {
    const detector = new DetectorConPuerta();
    const m = montar({ detector, fotos: 2 });
    const ids = [await m.crear()];
    for (const n of [2, 3]) {
      m.repo.agregarServicio({ id: `s${n}`, estado: 'inspeccion_inicial', conductorUserId: `u-cond${n}`, clienteUserId: `u-cli${n}` });
      m.repo.agregarInspeccion({ id: `i${n}`, servicioId: `s${n}`, estado: 'cerrada' });
      m.repo.agregarFoto({ id: `g${n}`, inspeccionId: `i${n}`, angulo: 'frontal', ruta: `i${n}/a.jpg`, estado: 'confirmada' });
      ids.push(await m.crear(`i${n}`));
    }
    for (const id of ids) m.procesador.encolar(id);
    await vi.waitFor(() => expect(detector.llamadas).toBe(2));
    await new Promise((r) => setTimeout(r, 20));
    expect(detector.llamadas).toBe(2); // el tercero sigue esperando cupo
    detector.abrirTodas();
    await vi.waitFor(() => expect(detector.llamadas).toBe(3));
    detector.abrirTodas();
    await m.procesador.esperarTodo();
    expect(detector.maximo).toBe(2);
    for (const id of ids) expect((await m.repo.obtenerReporte(id))?.estado).toBe('borrador_ia');
  });

  it('el barrido retoma los reportes generándose sin reclamo vigente (no los que otro está procesando)', async () => {
    const m = montar({ guion: ok() });
    m.repo.agregarServicio({ id: 's2', estado: 'inspeccion_inicial', conductorUserId: 'u-cond2', clienteUserId: 'u-cli2' });
    m.repo.agregarInspeccion({ id: 'i2', servicioId: 's2', estado: 'cerrada' });
    m.repo.agregarFoto({ id: 'g1', inspeccionId: 'i2', angulo: 'frontal', ruta: 'i2/a.jpg', estado: 'confirmada' });
    const libre = await m.crear('i1');
    const ocupado = await m.crear('i2');
    await m.repo.reclamarReporte(ocupado, 3, 300);
    expect(await m.procesador.reanudarPendientes()).toBe(1);
    await m.procesador.esperarTodo();
    expect((await m.repo.obtenerReporte(libre))?.estado).toBe('borrador_ia');
    expect((await m.repo.obtenerReporte(ocupado))?.estado).toBe('generando');
  });

  it('un reporte sin ninguna foto confirmada no se analiza: pasa a manual', async () => {
    const m = montar({ guion: ok(), fotos: 0 });
    const id = await m.crear();
    expect(await m.procesador.procesar(id)).toBe('manual');
    expect(m.detector.llamadas).toEqual([]);
    expect(m.logs).toContain('REPORTE_SIN_FOTOS');
  });

  it('encolar nunca lanza ni deja una promesa sin atender si el procesamiento falla: registra solo un código', async () => {
    const m = montar({ guion: ok() });
    const id = await m.crear();
    m.repo.fallarEn('obtenerReporte', new Error('base caída con datos: u-cond'));
    m.procesador.encolar(id);
    await m.procesador.esperarTodo();
    expect(m.logs).toEqual(['REPORTE_PROCESAMIENTO_FALLIDO']);
  });
});

describe('privacidad de los registros (RH15-55)', () => {
  it('cada aviso del procesador es un código con parámetros simples: nunca ids, rutas, fotos ni respuestas del modelo', async () => {
    const casos: Opciones[] = [
      { guion: fallo('error_proveedor') },
      { guion: { ok: true, textoRespuesta: 'texto secreto del modelo que no es JSON', tokens: 5 } },
      { guion: ok(hallazgo('F1', { tipo: 'incendio' })) },
      { guion: ok(), limites: resolverLimites({ DANOS_MAX_LLAMADAS: '1' }) },
    ];
    for (const caso of casos) {
      const m = montar(caso);
      const id = await m.crear();
      for (let i = 0; i < 3; i++) await m.procesador.procesar(id);
      for (const aviso of m.logs) {
        expect(aviso, aviso).toMatch(/^[A-Z][A-Z_]+( [a-z_]+=[A-Za-z0-9_.]+)*$/);
        expect(aviso).not.toMatch(/secreto|\.jpg|u-cond|u-cli|i1|rep-/);
      }
    }
  });

  it('al detector solo le llega el alias, el ángulo y el JPEG: nunca un id real, una ruta ni datos del cliente', async () => {
    const m = montar({ guion: ok() });
    const id = await m.crear();
    await m.procesador.procesar(id);
    const visto = JSON.stringify(m.detector.llamadas);
    expect(visto).not.toMatch(/f\d+|i1\/|rep-|s1|u-cli|u-cond/);
  });
});
