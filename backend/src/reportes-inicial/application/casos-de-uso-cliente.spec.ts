import { AlmacenFotos } from '../../inspecciones/application/almacen-fotos.js';
import { LIMITES_REPORTE, resolverLimites, type LimitesReporte } from '../domain/limites.js';
import { ReportesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import type { Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { ListarAvisosConductorUseCase } from './listar-avisos-conductor.use-case.js';
import { ListarPendientesClienteUseCase } from './listar-pendientes-cliente.use-case.js';
import { ObtenerReporteUseCase } from './obtener-reporte.use-case.js';
import { ObtenerUrlFotoReporteUseCase } from './obtener-url-foto-reporte.use-case.js';
import { ColaAnalisis } from './procesador-reportes.service.js';
import { NotificadorReporte, type NotificacionNueva } from './notificador-reporte.js';
import { ResponderReporteUseCase } from './responder-reporte.use-case.js';
import type { VistaReporte } from './vista-reporte.js';

// HU15 · T11 · RH15-27…32, 36…39, 49…52, 78. Casos de uso de LECTURA y del CLIENTE. Regla única: ajeno o inexistente → 404 · rol equivocado
// sobre su propio servicio → 403 · rol correcto en el estado equivocado → 409 · datos inválidos → 400 · repetir lo mismo es idempotente.
const conductor: Actor = { rol: 'conductor', userId: 'u-cond' };
const otroConductor: Actor = { rol: 'conductor', userId: 'u-otro' };
const cliente: Actor = { rol: 'cliente', userId: 'u-cli' };
const otroCliente: Actor = { rol: 'cliente', userId: 'u-otro-cli' };
const admin: Actor = { rol: 'admin', userId: 'u-adm' };
const HORA = 3_600_000;

class NotificadorFalso extends NotificadorReporte {
  readonly enviadas: NotificacionNueva[] = [];
  falla = false;
  async notificar(n: NotificacionNueva): Promise<void> {
    if (this.falla) throw new Error('la base de notificaciones está caída');
    this.enviadas.push(n);
  }
}

class ColaFalsa extends ColaAnalisis {
  readonly encolados: string[] = [];
  encolar(reporteId: string): void {
    this.encolados.push(reporteId);
  }
}

class AlmacenFalso extends AlmacenFotos {
  falla = false;
  readonly firmadas: Array<{ ruta: string; segundos: number }> = [];
  async subir(): Promise<void> {
    throw new Error('no se usa');
  }
  async borrar(): Promise<void> {
    throw new Error('no se usa');
  }
  async firmar(ruta: string, segundos: number): Promise<string> {
    if (this.falla) throw new Error(`Storage caído en ${ruta}`);
    this.firmadas.push({ ruta, segundos });
    return `https://almacen.test/firmada?token=abc&exp=${segundos}`;
  }
}

const IA = (fotoId: string, confianza = 0.8) => ({ fotoId, tipo: 'rayon' as const, zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 }, confianza, descripcion: 'rayón' });
const CONSUMO = { llamadas: 1, tokens: 1000, lotes: 1 };
const RECHAZO = { aceptar: false, comentario: 'no coincide', marcas: [], agregados: [], maxRondas: 3 };

class Reloj {
  ms = Date.parse('2026-10-16T08:00:00.000Z');
  ahora = () => new Date(this.ms);
}

function montar(opciones: { limites?: LimitesReporte } = {}) {
  const reloj = new Reloj();
  const repo = new ReportesRepositorioMemoria(reloj.ahora);
  repo.agregarServicio({ id: 's1', estado: 'inspeccion_inicial', conductorUserId: 'u-cond', clienteUserId: 'u-cli' });
  repo.agregarInspeccion({ id: 'i1', servicioId: 's1', estado: 'cerrada' });
  repo.agregarFoto({ id: 'f1', inspeccionId: 'i1', angulo: 'frontal', ruta: 'i1/a.jpg', estado: 'confirmada' });
  repo.agregarFoto({ id: 'f2', inspeccionId: 'i1', angulo: 'trasera', ruta: 'i1/b.jpg', estado: 'confirmada' });
  repo.agregarFoto({ id: 'f3', inspeccionId: 'i1', angulo: 'capo', ruta: 'i1/c.jpg', estado: 'subida' });
  repo.agregarServicio({ id: 's2', estado: 'inspeccion_inicial', conductorUserId: 'u-cond', clienteUserId: 'u-cli2' });
  repo.agregarInspeccion({ id: 'i2', servicioId: 's2', estado: 'cerrada' });
  repo.agregarFoto({ id: 'g1', inspeccionId: 'i2', angulo: 'frontal', ruta: 'i2/a.jpg', estado: 'confirmada' });
  const limites = opciones.limites ?? LIMITES_REPORTE;
  const cola = new ColaFalsa();
  const almacen = new AlmacenFalso();
  const notificador = new NotificadorFalso();
  return {
    repo,
    notificador,
    reloj,
    cola,
    almacen,
    obtener: new ObtenerReporteUseCase(repo, cola, limites, reloj.ahora),
    responder: new ResponderReporteUseCase(repo, limites, notificador),
    pendientes: new ListarPendientesClienteUseCase(repo, limites, reloj.ahora),
    avisos: new ListarAvisosConductorUseCase(repo),
    url: new ObtenerUrlFotoReporteUseCase(repo, almacen),
  };
}
type Montaje = ReturnType<typeof montar>;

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
const completa = (v: unknown): VistaReporte => {
  const vista = v as VistaReporte | { disponible: false };
  if (!vista.disponible) throw new Error('se esperaba una vista disponible');
  return vista;
};

async function generando(m: Montaje) {
  return (await m.repo.crearReporte('i1', true)).reporte;
}
async function borrador(m: Montaje) {
  const r = await generando(m);
  await m.repo.reclamarReporte(r.id, 3, 300);
  // Un hallazgo confirmado, uno propuesto (de confianza baja) y uno descartado.
  await m.repo.agregarHallazgosIa(r.id, [IA('f1', 0.9), IA('f2', 0.3), IA('f1', 0.5)], CONSUMO);
  await m.repo.terminarAnalisis(r.id, { proveedor: 'p', modelo: 'm', versionPrompt: 'v1', hash: null, motivoManual: null, parcial: false });
  const hs = await m.repo.listarHallazgos(r.id);
  return { reporteId: r.id, confirmado: hs[0]!.id, propuesto: hs[1]!.id, descartado: hs[2]!.id };
}
async function enviado(m: Montaje) {
  const b = await borrador(m);
  await m.repo.auditarHallazgo(b.confirmado, { estado: 'confirmado' });
  await m.repo.auditarHallazgo(b.propuesto, { estado: 'confirmado' });
  await m.repo.auditarHallazgo(b.descartado, { estado: 'descartado' });
  await m.repo.enviarReporte(b.reporteId, 'u-cond');
  return b;
}

describe('ObtenerReporteUseCase · vista por rol (RH15-27, RH15-50)', () => {
  it('el cliente sin reporte, con uno generándose o en borrador recibe «aún no disponible» (sin 404: no revela nada)', async () => {
    const m = montar();
    expect(await m.obtener.execute(cliente, 's1')).toEqual({ disponible: false });
    await generando(m);
    expect(await m.obtener.execute(cliente, 's1')).toEqual({ disponible: false });
    const b = montar();
    await borrador(b);
    expect(await b.obtener.execute(cliente, 's1')).toEqual({ disponible: false });
  });

  it('el cliente ve el reporte enviado con SOLO los hallazgos confirmados, y nunca la banda ni el número de confianza', async () => {
    const m = montar();
    const b = await enviado(m);
    const v = completa(await m.obtener.execute(cliente, 's1'));
    expect(v.id).toBe(b.reporteId);
    expect(v.estado).toBe('enviado_cliente');
    expect(v.hallazgos.map((h) => h.id).sort()).toEqual([b.confirmado, b.propuesto].sort()); // el descartado no llega
    expect(JSON.stringify(v)).not.toMatch(/confianza|banda|ruta|i1\/|proveedor|tokens/i);
    expect(v.fotos.map((f) => f.fotoId)).toEqual(['f1', 'f2']); // solo las confirmadas
  });

  it('el cliente no ve los hallazgos «propuestos» ni de un reporte en borrador aunque pregunte directo', async () => {
    const m = montar();
    const b = await borrador(m);
    const v = await m.obtener.execute(cliente, 's1');
    expect(v).toEqual({ disponible: false });
    expect(JSON.stringify(v)).not.toContain(b.propuesto);
  });

  it('el conductor ve el borrador completo con la BANDA de cada hallazgo y el resumen', async () => {
    const m = montar();
    await borrador(m);
    const v = completa(await m.obtener.execute(conductor, 's1'));
    expect(v.estado).toBe('borrador_ia');
    expect(v.hallazgos).toHaveLength(3);
    expect(v.hallazgos.map((h) => h.banda)).toEqual(['alta', 'baja', 'media']);
    expect(v.resumen).toMatchObject({ propuestos: 3, bajaConfianza: 1 });
    expect(JSON.stringify(v)).not.toMatch(/"confianza"/);
  });

  it('el administrador lee igual que el conductor; sin reporte, conductor y administrador reciben 404', async () => {
    const m = montar();
    expect(await codigoDe(m.obtener.execute(conductor, 's1'))).toBe('REPORTE_NO_ENCONTRADO');
    expect(await codigoDe(m.obtener.execute(admin, 's1'))).toBe('REPORTE_NO_ENCONTRADO');
    await borrador(m);
    expect(completa(await m.obtener.execute(admin, 's1')).hallazgos).toHaveLength(3);
  });

  it('ajeno o inexistente → 404 (el mismo error); un rol desconocido → 403', async () => {
    const m = montar();
    await enviado(m);
    expect(await codigoDe(m.obtener.execute(otroCliente, 's1'))).toBe('NO_ENCONTRADO');
    expect(await codigoDe(m.obtener.execute(otroConductor, 's1'))).toBe('NO_ENCONTRADO');
    expect(await codigoDe(m.obtener.execute(cliente, 'no-existe'))).toBe('NO_ENCONTRADO');
    expect(await codigoDe(m.obtener.execute({ rol: 'otro', userId: 'u-cli' }, 's1'))).toBe('PROHIBIDO');
  });

  it('«sin respuesta» se calcula al leer con la hora del servidor: a las 24 h exactas ya cuenta', async () => {
    const m = montar();
    await enviado(m);
    m.reloj.ms += 24 * HORA - 1000;
    expect(completa(await m.obtener.execute(cliente, 's1')).sinRespuesta).toBe(false);
    m.reloj.ms += 1000;
    expect(completa(await m.obtener.execute(cliente, 's1')).sinRespuesta).toBe(true);
    expect(completa(await m.obtener.execute(conductor, 's1')).sinRespuesta).toBe(true);
  });

  it('el barrido al leer: el conductor que lee un reporte «generando» sin reclamo vigente lo retoma; con el reclamo vigente, no', async () => {
    const m = montar();
    const r = await generando(m);
    await m.obtener.execute(conductor, 's1');
    expect(m.cola.encolados).toEqual([r.id]);
    await m.repo.reclamarReporte(r.id, 3, 300);
    await m.obtener.execute(conductor, 's1');
    expect(m.cola.encolados).toEqual([r.id]); // el reclamo está vigente: nada nuevo
    m.reloj.ms += 301_000;
    await m.obtener.execute(conductor, 's1');
    expect(m.cola.encolados).toEqual([r.id, r.id]); // caducó: se retoma
  });

  it('leer nunca encola en otros casos (reporte ya terminado, o lectura del cliente o del administrador)', async () => {
    const m = montar();
    await generando(m);
    await m.obtener.execute(cliente, 's1');
    await m.obtener.execute(admin, 's1');
    expect(m.cola.encolados).toEqual([]);
    const b = montar();
    await borrador(b);
    await b.obtener.execute(conductor, 's1');
    expect(b.cola.encolados).toEqual([]);
  });

  it('tras ajustar una discrepancia, el conductor ve el comentario del cliente de la versión anterior', async () => {
    const m = montar();
    const b = await enviado(m);
    await m.repo.responderReporte(b.reporteId, 'u-cli', { ...RECHAZO, comentario: 'No coincide el rayón' });
    expect(completa(await m.obtener.execute(conductor, 's1')).respuesta).toMatchObject({ aceptado: false, comentario: 'No coincide el rayón' });
    await m.repo.ajustarReporte(b.reporteId, 'u-cond');
    const v2 = completa(await m.obtener.execute(conductor, 's1'));
    expect(v2).toMatchObject({ version: 2, estado: 'borrador_manual' });
    expect(v2.respuestaAnterior).toEqual({ comentario: 'No coincide el rayón' });
    // La versión 2 es un borrador: el cliente no la ve hasta que el conductor la envíe.
    expect(await m.obtener.execute(cliente, 's1')).toEqual({ disponible: false });
  });
});

describe('ResponderReporteUseCase (RH15-28…32)', () => {
  it('acepta: aceptado con hora del servidor, y repetirlo responde igual sin cambiar la hora (idempotente)', async () => {
    const m = montar();
    const b = await enviado(m);
    expect(await m.responder.execute(cliente, 's1', { aceptar: true })).toEqual({ resultado: 'aceptado', repetida: false, conCorrecciones: false });
    const hora = (await m.repo.obtenerReporte(b.reporteId))?.respondidoAt;
    m.reloj.ms += HORA;
    expect(await m.responder.execute(cliente, 's1', { aceptar: true })).toEqual({ resultado: 'aceptado', repetida: true, conCorrecciones: false });
    expect((await m.repo.obtenerReporte(b.reporteId))?.respondidoAt).toEqual(hora);
  });

  it('cuando el cliente NO acepta, el CONDUCTOR recibe una notificación (RH15-81); repetir la respuesta no la duplica', async () => {
    const m = montar();
    await enviado(m);
    await m.responder.execute(cliente, 's1', { aceptar: false, comentario: 'no coincide' });
    await m.responder.execute(cliente, 's1', { aceptar: false, comentario: 'no coincide' });
    expect(m.notificador.enviadas).toEqual([
      {
        userId: 'u-cond',
        servicioId: 's1',
        tipo: 'reporte_no_aceptado',
        titulo: 'El cliente no aceptó el reporte',
        texto: 'El cliente no estuvo de acuerdo con el reporte. Revisa lo que marcó y ajústalo.',
        ruta: '/reporte-inicial/s1',
      },
    ]);
  });

  it('cuando el cliente ACEPTA, el conductor también recibe una notificación (una sola, aunque repita la respuesta)', async () => {
    const m = montar();
    await enviado(m);
    await m.responder.execute(cliente, 's1', { aceptar: true });
    await m.responder.execute(cliente, 's1', { aceptar: true });
    expect(m.notificador.enviadas).toEqual([
      {
        userId: 'u-cond',
        servicioId: 's1',
        tipo: 'reporte_aceptado',
        titulo: 'El cliente aceptó el reporte',
        texto: 'El cliente aceptó el reporte del estado inicial. Ya puedes llevar el vehículo al lavadero.',
        ruta: '/reporte-inicial/s1',
      },
    ]);
  });

  it('si acepta CON correcciones, el texto lo dice', async () => {
    const m = montar();
    const b = await enviado(m);
    await m.responder.execute(cliente, 's1', { aceptar: true, marcas: [{ hallazgoId: b.confirmado, noCoincide: true }] });
    expect(m.notificador.enviadas.map((n) => n.texto)).toEqual(['El cliente aceptó el reporte con algunas correcciones. Revísalas; ya puedes llevar el vehículo al lavadero.']);
  });

  it('si guardar la notificación falla, la respuesta NO falla', async () => {
    const m = montar();
    await enviado(m);
    m.notificador.falla = true;
    expect(await m.responder.execute(cliente, 's1', { aceptar: false, comentario: 'no coincide' })).toMatchObject({ resultado: 'con_discrepancia', repetida: false });
  });

  it('acepta CON correcciones en una sola operación: marca «no coincide», comenta y agrega lo que falta', async () => {
    const m = montar();
    const b = await enviado(m);
    const r = await m.responder.execute(cliente, 's1', {
      aceptar: true,
      comentario: 'Todo bien salvo una cosa',
      marcas: [{ hallazgoId: b.confirmado, noCoincide: true, comentario: 'No lo veo' }],
      agregados: [{ fotoId: 'f2', tipo: 'abolladura', zona: { x: 0.2, y: 0.2, ancho: 0.1, alto: 0.1 }, comentario: 'falta esta' }],
    });
    expect(r).toEqual({ resultado: 'aceptado', repetida: false, conCorrecciones: true });
    expect(await m.repo.obtenerReporte(b.reporteId)).toMatchObject({ estado: 'aceptado', conCorrecciones: true, comentarioCliente: 'Todo bien salvo una cosa', respondidoPor: 'u-cli' });
    expect(await m.repo.obtenerHallazgo(b.confirmado)).toMatchObject({ noCoincide: true, comentarioCliente: 'No lo veo' });
    expect((await m.repo.listarHallazgos(b.reporteId)).filter((h) => h.origen === 'cliente')).toHaveLength(1);
  });

  it('rechaza con detalle → con_discrepancia (ronda 1); sin detalle → 400 DISCREPANCIA_SIN_DETALLE y no cambia nada', async () => {
    const m = montar();
    const b = await enviado(m);
    expect(await codigoDe(m.responder.execute(cliente, 's1', { aceptar: false }))).toBe('DISCREPANCIA_SIN_DETALLE');
    expect(await codigoDe(m.responder.execute(cliente, 's1', { aceptar: false, comentario: '   ' }))).toBe('DISCREPANCIA_SIN_DETALLE');
    expect((await m.repo.obtenerReporte(b.reporteId))?.estado).toBe('enviado_cliente');
    expect(await m.responder.execute(cliente, 's1', { aceptar: false, comentario: 'no coincide' })).toEqual({ resultado: 'con_discrepancia', repetida: false, conCorrecciones: true });
    expect(await m.repo.obtenerReporte(b.reporteId)).toMatchObject({ estado: 'con_discrepancia', ronda: 1 });
  });

  it('el tercer rechazo (límite configurado) deja el reporte escalado a administración; antes no', async () => {
    const m = montar();
    const b = await enviado(m);
    let actual = b.reporteId;
    for (let ronda = 1; ronda <= 3; ronda++) {
      await m.responder.execute(cliente, 's1', { aceptar: false, comentario: `ronda ${ronda}` });
      expect((await m.repo.obtenerReporte(actual))?.escaladoAt === null, `ronda ${ronda}`).toBe(ronda < 3);
      if (ronda < 3) {
        actual = (await m.repo.ajustarReporte(actual, 'u-cond')).reporteId;
        for (const h of (await m.repo.listarHallazgos(actual)).filter((x) => x.estado === 'propuesto')) await m.repo.auditarHallazgo(h.id, { estado: 'descartado' });
        await m.repo.enviarReporte(actual, 'u-cond');
      }
    }
  });

  it('con otro máximo de rondas configurado, escala en la primera', async () => {
    const m = montar({ limites: resolverLimites({ DANOS_MAX_RONDAS: '1' }) });
    const b = await enviado(m);
    await m.responder.execute(cliente, 's1', { aceptar: false, comentario: 'no' });
    expect((await m.repo.obtenerReporte(b.reporteId))?.escaladoAt).not.toBeNull();
  });

  it('sanea el comentario general (sin marcado ni caracteres de control, máximo 500) y los de cada marca (máximo 280)', async () => {
    const m = montar();
    const b = await enviado(m);
    await m.responder.execute(cliente, 's1', {
      aceptar: true,
      comentario: `<script>x</script>${'a'.repeat(700)}`,
      marcas: [{ hallazgoId: b.confirmado, noCoincide: true, comentario: `<b>no</b> ${'b'.repeat(500)}` }],
    });
    const general = (await m.repo.obtenerReporte(b.reporteId))?.comentarioCliente ?? '';
    const marca = (await m.repo.obtenerHallazgo(b.confirmado))?.comentarioCliente ?? '';
    expect(general).not.toMatch(/[<>]/);
    expect(Array.from(general).length).toBeLessThanOrEqual(500);
    expect(marca).not.toMatch(/[<>]/);
    expect(Array.from(marca).length).toBeLessThanOrEqual(280);
  });

  it.each([
    ['aceptar ausente', {}],
    ['aceptar que no es booleano', { aceptar: 'si' }],
    ['comentario que no es texto', { aceptar: true, comentario: 5 }],
    ['marcas que no es un arreglo', { aceptar: true, marcas: 'todas' }],
    ['una marca sin hallazgo', { aceptar: true, marcas: [{ noCoincide: true }] }],
    ['una marca con noCoincide que no es booleano', { aceptar: true, marcas: [{ hallazgoId: 'h', noCoincide: 'si' }] }],
    ['una marca que no es un objeto', { aceptar: true, marcas: ['h'] }],
    ['una marca con comentario que no es texto', { aceptar: true, marcas: [{ hallazgoId: 'h', noCoincide: true, comentario: 3 }] }],
    ['agregados que no es un arreglo', { aceptar: true, agregados: {} }],
    ['un agregado con tipo fuera del enum', { aceptar: true, agregados: [{ fotoId: 'f1', tipo: 'incendio' }] }],
    ['un agregado sin foto', { aceptar: true, agregados: [{ tipo: 'golpe' }] }],
    ['un agregado con zona fuera de la imagen', { aceptar: true, agregados: [{ fotoId: 'f1', tipo: 'golpe', zona: { x: 0.9, y: 0, ancho: 0.5, alto: 0.5 } }] }],
    ['demasiadas marcas', { aceptar: true, marcas: Array.from({ length: 101 }, () => ({ hallazgoId: 'h', noCoincide: true })) }],
    ['demasiados agregados', { aceptar: true, agregados: Array.from({ length: 21 }, () => ({ fotoId: 'f1', tipo: 'golpe' })) }],
  ])('%s → 400 DATOS_INVALIDOS y no cambia nada', async (_caso, entrada) => {
    const m = montar();
    const b = await enviado(m);
    expect(await codigoDe(m.responder.execute(cliente, 's1', entrada as never))).toBe('DATOS_INVALIDOS');
    expect((await m.repo.obtenerReporte(b.reporteId))?.estado).toBe('enviado_cliente');
  });

  it('un agregado con una foto de otro servicio → 400 FOTO_NO_CORRESPONDE y se deshace todo (también las marcas)', async () => {
    const m = montar();
    const b = await enviado(m);
    const entrada = {
      aceptar: true,
      marcas: [{ hallazgoId: b.confirmado, noCoincide: true, comentario: 'x' }],
      agregados: [{ fotoId: 'g1', tipo: 'golpe' }],
    };
    expect(await codigoDe(m.responder.execute(cliente, 's1', entrada))).toBe('FOTO_NO_CORRESPONDE');
    expect(await m.repo.obtenerHallazgo(b.confirmado)).toMatchObject({ noCoincide: false, comentarioCliente: null });
    expect((await m.repo.obtenerReporte(b.reporteId))?.estado).toBe('enviado_cliente');
  });

  it('sin reporte → 404; en borrador o generándose → 409; ya aceptado, un rechazo tardío → 409', async () => {
    const m = montar();
    expect(await codigoDe(m.responder.execute(cliente, 's1', { aceptar: true }))).toBe('REPORTE_NO_ENCONTRADO');
    await generando(m);
    expect(await codigoDe(m.responder.execute(cliente, 's1', { aceptar: true }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    const e = montar();
    await enviado(e);
    await e.responder.execute(cliente, 's1', { aceptar: true });
    expect(await codigoDe(e.responder.execute(cliente, 's1', RECHAZO))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('roles: el conductor y el administrador → 403; ajeno → 404; el reporte no cambia', async () => {
    const m = montar();
    const b = await enviado(m);
    expect(await codigoDe(m.responder.execute(conductor, 's1', { aceptar: true }))).toBe('PROHIBIDO');
    expect(await codigoDe(m.responder.execute(admin, 's1', { aceptar: true }))).toBe('PROHIBIDO');
    expect(await codigoDe(m.responder.execute(otroCliente, 's1', { aceptar: true }))).toBe('NO_ENCONTRADO');
    expect(await codigoDe(m.responder.execute(otroConductor, 's1', { aceptar: true }))).toBe('NO_ENCONTRADO');
    expect((await m.repo.obtenerReporte(b.reporteId))?.estado).toBe('enviado_cliente');
  });
});

describe('ListarPendientesClienteUseCase (RH15-36, RH15-37)', () => {
  it('lista solo los reportes enviados de SUS servicios, con la hora del envío y si ya pasó el plazo', async () => {
    const m = montar();
    expect(await m.pendientes.execute(cliente)).toEqual([]);
    const b = await enviado(m);
    expect(await m.pendientes.execute(cliente)).toEqual([{ servicioId: 's1', reporteId: b.reporteId, version: 1, enviadoAt: '2026-10-16T08:00:00.000Z', sinRespuesta: false }]);
    m.reloj.ms += 24 * HORA;
    expect((await m.pendientes.execute(cliente))[0]?.sinRespuesta).toBe(true);
    expect(await m.pendientes.execute(otroCliente)).toEqual([]);
  });

  it('un reporte ya respondido deja de estar pendiente; un borrador nunca lo está', async () => {
    const m = montar();
    await borrador(m);
    expect(await m.pendientes.execute(cliente)).toEqual([]);
    const e = montar();
    await enviado(e);
    await e.responder.execute(cliente, 's1', { aceptar: true });
    expect(await e.pendientes.execute(cliente)).toEqual([]);
  });

  it('solo el cliente: conductor, administrador y roles desconocidos → 403', async () => {
    const m = montar();
    for (const actor of [conductor, admin, { rol: 'otro', userId: 'u-cli' }]) expect(await codigoDe(m.pendientes.execute(actor)), actor.rol).toBe('PROHIBIDO');
  });
});

describe('ListarAvisosConductorUseCase (RH15-78)', () => {
  it('lista las respuestas del cliente que el conductor aún no vio, y desaparecen al marcarlas vistas', async () => {
    const m = montar();
    const b = await enviado(m);
    expect(await m.avisos.execute(conductor)).toEqual([]);
    await m.repo.responderReporte(b.reporteId, 'u-cli', RECHAZO);
    expect(await m.avisos.execute(conductor)).toEqual([
      { servicioId: 's1', reporteId: b.reporteId, version: 1, estado: 'con_discrepancia', conCorrecciones: true, respondidoAt: '2026-10-16T08:00:00.000Z', escalado: false },
    ]);
    expect(await m.avisos.execute(otroConductor)).toEqual([]);
    await m.repo.marcarVisto(b.reporteId);
    expect(await m.avisos.execute(conductor)).toEqual([]);
  });

  it('solo el conductor: cliente, administrador y roles desconocidos → 403', async () => {
    const m = montar();
    for (const actor of [cliente, admin, { rol: 'otro', userId: 'u-cond' }]) expect(await codigoDe(m.avisos.execute(actor)), actor.rol).toBe('PROHIBIDO');
  });
});

describe('ObtenerUrlFotoReporteUseCase (RH15-49)', () => {
  it('el conductor y el administrador piden la URL firmada de 180 s de una foto confirmada (aun en un borrador); solo viaja la URL y su vigencia', async () => {
    const m = montar();
    await borrador(m);
    for (const actor of [conductor, admin]) {
      expect(await m.url.execute(actor, 's1', 'f1')).toEqual({ url: 'https://almacen.test/firmada?token=abc&exp=180', expiraEnSegundos: 180 });
    }
    expect(m.almacen.firmadas).toEqual([
      { ruta: 'i1/a.jpg', segundos: 180 },
      { ruta: 'i1/a.jpg', segundos: 180 },
    ]);
  });

  it('el cliente solo la obtiene cuando el reporte ya se le envió; antes → 404 (no ve ni los borradores)', async () => {
    const m = montar();
    await borrador(m);
    expect(await codigoDe(m.url.execute(cliente, 's1', 'f1'))).toBe('REPORTE_NO_ENCONTRADO');
    expect(m.almacen.firmadas).toEqual([]);
    const e = montar();
    await enviado(e);
    expect((await e.url.execute(cliente, 's1', 'f1')).expiraEnSegundos).toBe(180);
  });

  it('una foto de otro servicio, una sin confirmar o inexistente → el MISMO 404, para cualquier rol', async () => {
    const m = montar();
    await enviado(m);
    for (const actor of [conductor, cliente, admin]) {
      for (const fotoId of ['g1', 'f3', 'no-existe']) expect(await codigoDe(m.url.execute(actor, 's1', fotoId)), `${actor.rol} ${fotoId}`).toBe('REPORTE_NO_ENCONTRADO');
    }
    expect(m.almacen.firmadas).toEqual([]);
  });

  it('ajeno → 404 del servicio; rol desconocido → 403; servicio sin inspección → 404', async () => {
    const m = montar();
    await enviado(m);
    expect(await codigoDe(m.url.execute(otroCliente, 's1', 'f1'))).toBe('NO_ENCONTRADO');
    expect(await codigoDe(m.url.execute(otroConductor, 's1', 'f1'))).toBe('NO_ENCONTRADO');
    expect(await codigoDe(m.url.execute({ rol: 'otro', userId: 'u-cli' }, 's1', 'f1'))).toBe('PROHIBIDO');
    m.repo.agregarServicio({ id: 's3', estado: 'inspeccion_inicial', conductorUserId: 'u-cond', clienteUserId: 'u-cli' });
    expect(await codigoDe(m.url.execute(conductor, 's3', 'f1'))).toBe('REPORTE_NO_ENCONTRADO');
  });

  it('si el almacén falla, 503 genérico: el error crudo (que trae la ruta) no sale', async () => {
    const m = montar();
    await borrador(m);
    m.almacen.falla = true;
    const e = await falla(m.url.execute(conductor, 's1', 'f1'));
    expect(e.code).toBe('NO_DISPONIBLE');
    expect(JSON.stringify(e.getResponse())).not.toMatch(/i1\/|Storage|ruta/);
  });
});
