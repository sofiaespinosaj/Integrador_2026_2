import { DetectorDanosSimulado } from '../infrastructure/detector-danos.simulado.js';
import { ReportesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import type { Actor } from './acceso.js';
import { AgregarHallazgoManualUseCase } from './agregar-hallazgo-manual.use-case.js';
import { AjustarReporteUseCase } from './ajustar-reporte.use-case.js';
import { AuditarHallazgoUseCase } from './auditar-hallazgo.use-case.js';
import { CrearReporteUseCase } from './crear-reporte.use-case.js';
import { EnviarReporteUseCase } from './enviar-reporte.use-case.js';
import { ErrorReporte } from './errores-reporte.js';
import { MarcarVistoUseCase } from './marcar-visto.use-case.js';
import { NotificadorReporte, type NotificacionNueva } from './notificador-reporte.js';
import { ColaAnalisis } from './procesador-reportes.service.js';

// HU15 · T10 · RH15-01, 02, 20…26, 33, 35, 50, 78. Casos de uso del CONDUCTOR sobre el reporte, con el repositorio en memoria. Regla única de
// códigos (tabla de acceso): ajeno o inexistente → 404 (se comprueba primero) · rol equivocado sobre su propio servicio → 403 · rol correcto
// en el estado equivocado → 409 · datos inválidos → 400 · repetir lo mismo es idempotente.
const conductor: Actor = { rol: 'conductor', userId: 'u-cond' };
const otroConductor: Actor = { rol: 'conductor', userId: 'u-otro' };
const cliente: Actor = { rol: 'cliente', userId: 'u-cli' };
const otroCliente: Actor = { rol: 'cliente', userId: 'u-otro-cli' };
const admin: Actor = { rol: 'admin', userId: 'u-adm' };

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

const IA = (fotoId: string) => ({ fotoId, tipo: 'rayon' as const, zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 }, confianza: 0.8, descripcion: 'rayón' });
const CONSUMO = { llamadas: 1, tokens: 1000, lotes: 1 };
const RESPUESTA = { aceptar: false, comentario: null, marcas: [], agregados: [], maxRondas: 3 };

function montar(opciones: { iaActiva?: boolean; servicioEstado?: string; inspeccion?: 'cerrada' | 'en_curso' | 'ninguna' } = {}) {
  const repo = new ReportesRepositorioMemoria(() => new Date('2026-10-16T08:00:00.000Z'));
  repo.agregarServicio({ id: 's1', estado: opciones.servicioEstado ?? 'inspeccion_inicial', conductorUserId: 'u-cond', clienteUserId: 'u-cli' });
  const inspeccion = opciones.inspeccion ?? 'cerrada';
  if (inspeccion !== 'ninguna') repo.agregarInspeccion({ id: 'i1', servicioId: 's1', estado: inspeccion });
  repo.agregarFoto({ id: 'f1', inspeccionId: 'i1', angulo: 'frontal', ruta: 'i1/a.jpg', estado: 'confirmada' });
  repo.agregarFoto({ id: 'f2', inspeccionId: 'i1', angulo: 'trasera', ruta: 'i1/b.jpg', estado: 'confirmada' });
  // Otro servicio del mismo conductor, para comprobar que un hallazgo de un reporte ajeno no se puede tocar.
  repo.agregarServicio({ id: 's2', estado: 'inspeccion_inicial', conductorUserId: 'u-cond', clienteUserId: 'u-cli2' });
  repo.agregarInspeccion({ id: 'i2', servicioId: 's2', estado: 'cerrada' });
  repo.agregarFoto({ id: 'g1', inspeccionId: 'i2', angulo: 'frontal', ruta: 'i2/a.jpg', estado: 'confirmada' });
  const detector = new DetectorDanosSimulado([], opciones.iaActiva ?? true);
  const cola = new ColaFalsa();
  const notificador = new NotificadorFalso();
  return {
    repo,
    cola,
    notificador,
    crear: new CrearReporteUseCase(repo, detector, cola),
    auditar: new AuditarHallazgoUseCase(repo),
    agregar: new AgregarHallazgoManualUseCase(repo),
    enviar: new EnviarReporteUseCase(repo, notificador),
    ajustar: new AjustarReporteUseCase(repo),
    visto: new MarcarVistoUseCase(repo),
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

// Estados del reporte del servicio s1.
async function conBorrador(m: Montaje) {
  const { reporte } = await m.repo.crearReporte('i1', true);
  await m.repo.reclamarReporte(reporte.id, 3, 300);
  await m.repo.agregarHallazgosIa(reporte.id, [IA('f1')], CONSUMO);
  await m.repo.terminarAnalisis(reporte.id, { proveedor: 'p', modelo: 'm', versionPrompt: 'v1', hash: null, motivoManual: null, parcial: false });
  const [hallazgo] = await m.repo.listarHallazgos(reporte.id);
  return { reporteId: reporte.id, hallazgoId: hallazgo!.id };
}
async function conEnviado(m: Montaje) {
  const base = await conBorrador(m);
  await m.repo.auditarHallazgo(base.hallazgoId, { estado: 'confirmado' });
  await m.repo.enviarReporte(base.reporteId, 'u-cond');
  return base;
}
async function conDiscrepancia(m: Montaje) {
  const base = await conEnviado(m);
  await m.repo.responderReporte(base.reporteId, 'u-cli', { ...RESPUESTA, comentario: 'no coincide' });
  return base;
}

describe('CrearReporteUseCase (RH15-01, RH15-02, RH15-53)', () => {
  it('con la inspección cerrada y el servicio en inspección inicial crea el reporte «generando» y encola el análisis', async () => {
    const m = montar();
    const r = await m.crear.execute(conductor, 's1');
    expect(r.creado).toBe(true);
    expect((await m.repo.obtenerReporte(r.reporteId))?.estado).toBe('generando');
    expect(m.cola.encolados).toEqual([r.reporteId]);
  });

  it('con la IA apagada nace «borrador_manual» (ia_apagada) y no se encola nada', async () => {
    const m = montar({ iaActiva: false });
    const r = await m.crear.execute(conductor, 's1');
    expect(await m.repo.obtenerReporte(r.reporteId)).toMatchObject({ estado: 'borrador_manual', motivoManual: 'ia_apagada' });
    expect(m.cola.encolados).toEqual([]);
  });

  it('es idempotente: repetirlo devuelve el mismo reporte (creado = false) y no crea otro', async () => {
    const m = montar();
    const a = await m.crear.execute(conductor, 's1');
    const b = await m.crear.execute(conductor, 's1');
    expect(b).toEqual({ reporteId: a.reporteId, creado: false });
    expect(await m.repo.listarReportesDeInspeccion('i1')).toHaveLength(1);
  });

  it('un reporte que ya salió de «generando» no se vuelve a encolar', async () => {
    const m = montar();
    const { reporteId } = await conBorrador(m);
    await m.crear.execute(conductor, 's1');
    expect(m.cola.encolados).toEqual([]);
    expect((await m.repo.obtenerReporte(reporteId))?.estado).toBe('borrador_ia');
  });

  it('ajeno o inexistente → 404 (el MISMO error); cliente dueño y administrador → 403', async () => {
    const m = montar();
    expect(await codigoDe(m.crear.execute(otroConductor, 's1'))).toBe('NO_ENCONTRADO');
    expect(await codigoDe(m.crear.execute(otroCliente, 's1'))).toBe('NO_ENCONTRADO');
    expect(await codigoDe(m.crear.execute(conductor, 'no-existe'))).toBe('NO_ENCONTRADO');
    expect(await codigoDe(m.crear.execute(cliente, 's1'))).toBe('PROHIBIDO');
    expect(await codigoDe(m.crear.execute(admin, 's1'))).toBe('PROHIBIDO');
    expect(m.cola.encolados).toEqual([]);
  });

  it('el 404 se comprueba ANTES que el estado: un conductor ajeno con el servicio en otro estado sigue viendo 404', async () => {
    const m = montar({ servicioEstado: 'en_camino_recogida' });
    expect(await codigoDe(m.crear.execute(otroConductor, 's1'))).toBe('NO_ENCONTRADO');
  });

  it('con el servicio en otro estado → 409 ESTADO_SERVICIO_INVALIDO', async () => {
    for (const estado of ['conductor_asignado', 'en_camino_recogida', 'en_camino_lavadero', 'cancelado']) {
      const m = montar({ servicioEstado: estado });
      expect(await codigoDe(m.crear.execute(conductor, 's1')), estado).toBe('ESTADO_SERVICIO_INVALIDO');
    }
  });

  it('sin inspección, o con la inspección sin cerrar → 409 INSPECCION_SIN_CERRAR', async () => {
    for (const inspeccion of ['ninguna', 'en_curso'] as const) {
      const m = montar({ inspeccion });
      expect(await codigoDe(m.crear.execute(conductor, 's1')), inspeccion).toBe('INSPECCION_SIN_CERRAR');
      expect(m.cola.encolados).toEqual([]);
    }
  });
});

describe('AuditarHallazgoUseCase (RH15-22)', () => {
  it('confirma, descarta y comenta un hallazgo de un borrador', async () => {
    const m = montar();
    const { hallazgoId } = await conBorrador(m);
    expect(await m.auditar.execute(conductor, 's1', hallazgoId, { estado: 'confirmado' })).toEqual({ hallazgoId, estado: 'confirmado' });
    await m.auditar.execute(conductor, 's1', hallazgoId, { estado: 'descartado', comentario: 'era un reflejo' });
    expect(await m.repo.obtenerHallazgo(hallazgoId)).toMatchObject({ estado: 'descartado', comentario: 'era un reflejo' });
  });

  it('puede comentar sin cambiar el estado, y un comentario vacío lo borra', async () => {
    const m = montar();
    const { hallazgoId } = await conBorrador(m);
    await m.auditar.execute(conductor, 's1', hallazgoId, { comentario: 'nota' });
    expect(await m.repo.obtenerHallazgo(hallazgoId)).toMatchObject({ estado: 'propuesto', comentario: 'nota' });
    await m.auditar.execute(conductor, 's1', hallazgoId, { comentario: '   ' });
    expect((await m.repo.obtenerHallazgo(hallazgoId))?.comentario).toBeNull();
  });

  it('el comentario se sanea y se recorta a 280 antes de guardarse', async () => {
    const m = montar();
    const { hallazgoId } = await conBorrador(m);
    await m.auditar.execute(conductor, 's1', hallazgoId, { comentario: `<b>golpe</b> ${'x'.repeat(400)}` });
    const comentario = (await m.repo.obtenerHallazgo(hallazgoId))?.comentario ?? '';
    expect(comentario).not.toMatch(/[<>]/);
    expect(Array.from(comentario).length).toBeLessThanOrEqual(280);
  });

  it.each([
    ['volver a «propuesto»', { estado: 'propuesto' }],
    ['un estado inventado', { estado: 'aceptado' }],
    ['un estado que no es texto', { estado: 3 }],
    ['nada que cambiar', {}],
    ['un comentario que no es texto', { comentario: 5 }],
    ['un comentario objeto', { comentario: { a: 1 } }],
  ])('%s → 400 DATOS_INVALIDOS y no cambia nada', async (_caso, entrada) => {
    const m = montar();
    const { hallazgoId } = await conBorrador(m);
    expect(await codigoDe(m.auditar.execute(conductor, 's1', hallazgoId, entrada as never))).toBe('DATOS_INVALIDOS');
    expect(await m.repo.obtenerHallazgo(hallazgoId)).toMatchObject({ estado: 'propuesto', comentario: null });
  });

  it('un hallazgo que no es de ESTE servicio (aunque el conductor sea el mismo) o que no existe → 404 REPORTE_NO_ENCONTRADO', async () => {
    const m = montar();
    await conBorrador(m);
    const ajeno = (await m.repo.crearReporte('i2', true)).reporte;
    await m.repo.agregarHallazgosIa(ajeno.id, [IA('g1')], CONSUMO);
    const [h2] = await m.repo.listarHallazgos(ajeno.id);
    expect(await codigoDe(m.auditar.execute(conductor, 's1', h2!.id, { estado: 'confirmado' }))).toBe('REPORTE_NO_ENCONTRADO');
    expect(await codigoDe(m.auditar.execute(conductor, 's1', 'no-existe', { estado: 'confirmado' }))).toBe('REPORTE_NO_ENCONTRADO');
    expect((await m.repo.obtenerHallazgo(h2!.id))?.estado).toBe('propuesto');
  });

  it('sin reporte → 404; generándose → 409 REPORTE_GENERANDO; enviado o definitivo → 409 REPORTE_NO_ADMITE_CAMBIOS', async () => {
    const m = montar();
    expect(await codigoDe(m.auditar.execute(conductor, 's1', 'h', { estado: 'confirmado' }))).toBe('REPORTE_NO_ENCONTRADO');
    const { reporte } = await m.repo.crearReporte('i1', true);
    await m.repo.reclamarReporte(reporte.id, 3, 300);
    await m.repo.agregarHallazgosIa(reporte.id, [IA('f1')], CONSUMO);
    const [h] = await m.repo.listarHallazgos(reporte.id);
    expect(await codigoDe(m.auditar.execute(conductor, 's1', h!.id, { estado: 'confirmado' }))).toBe('REPORTE_GENERANDO');

    const e = montar();
    const base = await conEnviado(e);
    expect(await codigoDe(e.auditar.execute(conductor, 's1', base.hallazgoId, { estado: 'descartado' }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    await e.repo.responderReporte(base.reporteId, 'u-cli', { ...RESPUESTA, aceptar: true });
    expect(await codigoDe(e.auditar.execute(conductor, 's1', base.hallazgoId, { estado: 'descartado' }))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('roles: cliente dueño y administrador → 403; ajeno → 404', async () => {
    const m = montar();
    const { hallazgoId } = await conBorrador(m);
    expect(await codigoDe(m.auditar.execute(cliente, 's1', hallazgoId, { estado: 'confirmado' }))).toBe('PROHIBIDO');
    expect(await codigoDe(m.auditar.execute(admin, 's1', hallazgoId, { estado: 'confirmado' }))).toBe('PROHIBIDO');
    expect(await codigoDe(m.auditar.execute(otroConductor, 's1', hallazgoId, { estado: 'confirmado' }))).toBe('NO_ENCONTRADO');
    expect((await m.repo.obtenerHallazgo(hallazgoId))?.estado).toBe('propuesto');
  });
});

describe('AgregarHallazgoManualUseCase (RH15-20, RH15-23)', () => {
  const ENTRADA = { fotoId: 'f2', tipo: 'golpe', zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 }, comentario: 'golpe en el paragolpes' };

  it('agrega un hallazgo a mano (origen conductor, con su autor y sin confianza) también en un borrador manual', async () => {
    const m = montar({ iaActiva: false });
    await m.crear.execute(conductor, 's1');
    const { hallazgoId } = await m.agregar.execute(conductor, 's1', ENTRADA);
    expect(await m.repo.obtenerHallazgo(hallazgoId)).toMatchObject({ origen: 'conductor', estado: 'agregado_a_mano', autorId: 'u-cond', confianza: null, fotoId: 'f2', tipo: 'golpe', comentario: 'golpe en el paragolpes' });
  });

  it('la zona y el comentario son opcionales', async () => {
    const m = montar({ iaActiva: false });
    await m.crear.execute(conductor, 's1');
    const { hallazgoId } = await m.agregar.execute(conductor, 's1', { fotoId: 'f1', tipo: 'abolladura' });
    expect(await m.repo.obtenerHallazgo(hallazgoId)).toMatchObject({ zona: null, comentario: null });
  });

  it('sanea y recorta el comentario', async () => {
    const m = montar({ iaActiva: false });
    await m.crear.execute(conductor, 's1');
    const { hallazgoId } = await m.agregar.execute(conductor, 's1', { ...ENTRADA, comentario: `<script>x</script>${'y'.repeat(400)}` });
    const comentario = (await m.repo.obtenerHallazgo(hallazgoId))?.comentario ?? '';
    expect(comentario).not.toMatch(/[<>]/);
    expect(Array.from(comentario).length).toBeLessThanOrEqual(280);
  });

  it.each([
    ['tipo fuera del enum', { ...ENTRADA, tipo: 'incendio' }],
    ['tipo que no es texto', { ...ENTRADA, tipo: 7 }],
    ['sin tipo', { fotoId: 'f1' }],
    ['sin foto', { tipo: 'golpe' }],
    ['foto que no es texto', { ...ENTRADA, fotoId: 5 }],
    ['foto vacía', { ...ENTRADA, fotoId: '' }],
    ['zona fuera de la imagen', { ...ENTRADA, zona: { x: 0.9, y: 0, ancho: 0.5, alto: 0.5 } }],
    ['zona con forma de arreglo', { ...ENTRADA, zona: [0.1, 0.1, 0.2, 0.2] }],
    ['comentario que no es texto', { ...ENTRADA, comentario: 12 }],
  ])('%s → 400 DATOS_INVALIDOS y no se guarda nada', async (_caso, entrada) => {
    const m = montar({ iaActiva: false });
    const { reporteId } = await m.crear.execute(conductor, 's1');
    expect(await codigoDe(m.agregar.execute(conductor, 's1', entrada as never))).toBe('DATOS_INVALIDOS');
    expect(await m.repo.listarHallazgos(reporteId)).toEqual([]);
  });

  it('una foto de otro servicio o inexistente → 400 FOTO_NO_CORRESPONDE', async () => {
    const m = montar({ iaActiva: false });
    await m.crear.execute(conductor, 's1');
    expect(await codigoDe(m.agregar.execute(conductor, 's1', { ...ENTRADA, fotoId: 'g1' }))).toBe('FOTO_NO_CORRESPONDE');
    expect(await codigoDe(m.agregar.execute(conductor, 's1', { ...ENTRADA, fotoId: 'no-existe' }))).toBe('FOTO_NO_CORRESPONDE');
  });

  it('generándose → 409 REPORTE_GENERANDO; enviado → 409 REPORTE_NO_ADMITE_CAMBIOS; sin reporte → 404', async () => {
    const g = montar();
    expect(await codigoDe(g.agregar.execute(conductor, 's1', ENTRADA))).toBe('REPORTE_NO_ENCONTRADO');
    await g.crear.execute(conductor, 's1');
    expect(await codigoDe(g.agregar.execute(conductor, 's1', ENTRADA))).toBe('REPORTE_GENERANDO');
    const e = montar();
    await conEnviado(e);
    expect(await codigoDe(e.agregar.execute(conductor, 's1', ENTRADA))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('roles: cliente dueño y administrador → 403; ajeno → 404', async () => {
    const m = montar({ iaActiva: false });
    await m.crear.execute(conductor, 's1');
    expect(await codigoDe(m.agregar.execute(cliente, 's1', ENTRADA))).toBe('PROHIBIDO');
    expect(await codigoDe(m.agregar.execute(admin, 's1', ENTRADA))).toBe('PROHIBIDO');
    expect(await codigoDe(m.agregar.execute(otroConductor, 's1', ENTRADA))).toBe('NO_ENCONTRADO');
  });
});

describe('EnviarReporteUseCase (RH15-24, RH15-25, RH15-26)', () => {
  it('con todo revisado envía el reporte al cliente; repetirlo es idempotente', async () => {
    const m = montar();
    const { reporteId, hallazgoId } = await conBorrador(m);
    await m.auditar.execute(conductor, 's1', hallazgoId, { estado: 'confirmado' });
    expect(await m.enviar.execute(conductor, 's1')).toEqual({ estado: 'enviado_cliente', repetida: false });
    expect(await m.enviar.execute(conductor, 's1')).toEqual({ estado: 'enviado_cliente', repetida: true });
    expect(await m.repo.obtenerReporte(reporteId)).toMatchObject({ estado: 'enviado_cliente', revisadoPor: 'u-cond' });
  });

  it('al enviar, el CLIENTE recibe UNA notificación (RH15-81); repetir el envío no la duplica', async () => {
    const m = montar();
    const { hallazgoId } = await conBorrador(m);
    await m.auditar.execute(conductor, 's1', hallazgoId, { estado: 'confirmado' });
    await m.enviar.execute(conductor, 's1');
    await m.enviar.execute(conductor, 's1');
    expect(m.notificador.enviadas).toEqual([
      {
        userId: 'u-cli',
        servicioId: 's1',
        tipo: 'reporte_enviado',
        titulo: 'Tienes un reporte por revisar',
        texto: 'Tu conductor te envió el reporte del estado inicial de tu vehículo. Revísalo y responde.',
        ruta: '/servicios/s1/reporte',
      },
    ]);
  });

  it('si guardar la notificación falla, el envío NO falla (el reporte queda enviado)', async () => {
    const m = montar();
    const { reporteId, hallazgoId } = await conBorrador(m);
    await m.auditar.execute(conductor, 's1', hallazgoId, { estado: 'confirmado' });
    m.notificador.falla = true;
    expect(await m.enviar.execute(conductor, 's1')).toEqual({ estado: 'enviado_cliente', repetida: false });
    expect((await m.repo.obtenerReporte(reporteId))?.estado).toBe('enviado_cliente');
  });

  it('un envío que falla (hallazgos sin revisar) no notifica a nadie', async () => {
    const m = montar();
    await conBorrador(m);
    await codigoDe(m.enviar.execute(conductor, 's1'));
    expect(m.notificador.enviadas).toEqual([]);
  });

  it('con hallazgos sin revisar → 409 HALLAZGOS_SIN_REVISAR con la cantidad que falta', async () => {
    const m = montar();
    await conBorrador(m);
    const e = await falla(m.enviar.execute(conductor, 's1'));
    expect(e.code).toBe('HALLAZGOS_SIN_REVISAR');
    expect(e.getResponse()).toMatchObject({ pendientes: 1 });
  });

  it('un reporte sin ningún hallazgo (la IA no vio daños o modo manual vacío) se puede enviar', async () => {
    const m = montar({ iaActiva: false });
    await m.crear.execute(conductor, 's1');
    expect((await m.enviar.execute(conductor, 's1')).estado).toBe('enviado_cliente');
  });

  it('generándose → 409 REPORTE_GENERANDO; sin reporte → 404; ya aceptado → 409 REPORTE_NO_ADMITE_CAMBIOS', async () => {
    const m = montar();
    expect(await codigoDe(m.enviar.execute(conductor, 's1'))).toBe('REPORTE_NO_ENCONTRADO');
    await m.crear.execute(conductor, 's1');
    expect(await codigoDe(m.enviar.execute(conductor, 's1'))).toBe('REPORTE_GENERANDO');
    const a = montar();
    const base = await conEnviado(a);
    await a.repo.responderReporte(base.reporteId, 'u-cli', { ...RESPUESTA, aceptar: true });
    expect(await codigoDe(a.enviar.execute(conductor, 's1'))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('roles: cliente dueño y administrador → 403; ajeno → 404', async () => {
    const m = montar();
    const { hallazgoId } = await conBorrador(m);
    await m.repo.auditarHallazgo(hallazgoId, { estado: 'confirmado' });
    expect(await codigoDe(m.enviar.execute(cliente, 's1'))).toBe('PROHIBIDO');
    expect(await codigoDe(m.enviar.execute(admin, 's1'))).toBe('PROHIBIDO');
    expect(await codigoDe(m.enviar.execute(otroConductor, 's1'))).toBe('NO_ENCONTRADO');
    expect(await codigoDe(m.enviar.execute(otroCliente, 's1'))).toBe('NO_ENCONTRADO');
  });
});

describe('AjustarReporteUseCase (RH15-33)', () => {
  it('desde con_discrepancia nace la versión siguiente como borrador manual sin IA, y nada se encola', async () => {
    const m = montar();
    const { reporteId } = await conDiscrepancia(m);
    const r = await m.ajustar.execute(conductor, 's1');
    expect(r.repetida).toBe(false);
    expect(r.reporteId).not.toBe(reporteId);
    expect(await m.repo.obtenerReporte(r.reporteId)).toMatchObject({ version: 2, estado: 'borrador_manual', motivoManual: 'ajuste_discrepancia' });
    expect((await m.repo.obtenerReporte(reporteId))?.estado).toBe('reemplazado');
    expect(m.cola.encolados).toEqual([]);
  });

  it('repetirlo (por ejemplo, tras perder la conexión) devuelve la misma versión nueva: idempotente', async () => {
    const m = montar();
    await conDiscrepancia(m);
    const a = await m.ajustar.execute(conductor, 's1');
    const b = await m.ajustar.execute(conductor, 's1');
    expect(b).toEqual({ reporteId: a.reporteId, repetida: true });
    expect(await m.repo.listarReportesDeInspeccion('i1')).toHaveLength(2);
  });

  it('solo se ajusta una discrepancia: en cualquier otro estado → 409 REPORTE_NO_ADMITE_CAMBIOS (un reporte aceptado es terminal)', async () => {
    const e = montar();
    await conEnviado(e);
    expect(await codigoDe(e.ajustar.execute(conductor, 's1'))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    const a = montar();
    const base = await conEnviado(a);
    await a.repo.responderReporte(base.reporteId, 'u-cli', { ...RESPUESTA, aceptar: true });
    expect(await codigoDe(a.ajustar.execute(conductor, 's1'))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
    const b = montar();
    await conBorrador(b);
    expect(await codigoDe(b.ajustar.execute(conductor, 's1'))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('sin reporte → 404; roles: cliente y administrador → 403, ajeno → 404', async () => {
    const m = montar();
    expect(await codigoDe(m.ajustar.execute(conductor, 's1'))).toBe('REPORTE_NO_ENCONTRADO');
    const d = montar();
    await conDiscrepancia(d);
    expect(await codigoDe(d.ajustar.execute(cliente, 's1'))).toBe('PROHIBIDO');
    expect(await codigoDe(d.ajustar.execute(admin, 's1'))).toBe('PROHIBIDO');
    expect(await codigoDe(d.ajustar.execute(otroConductor, 's1'))).toBe('NO_ENCONTRADO');
    expect((await d.repo.obtenerReporteVigente('s1'))?.estado).toBe('con_discrepancia');
  });
});

describe('MarcarVistoUseCase (RH15-78)', () => {
  it('marca el aviso como visto (hora del servidor) y repetirlo no falla: es idempotente', async () => {
    const m = montar();
    const { reporteId } = await conEnviado(m);
    await m.repo.responderReporte(reporteId, 'u-cli', { ...RESPUESTA, aceptar: true });
    await m.visto.execute(conductor, 's1');
    expect((await m.repo.obtenerReporte(reporteId))?.vistoConductorAt).toEqual(new Date('2026-10-16T08:00:00.000Z'));
    await expect(m.visto.execute(conductor, 's1')).resolves.toBeUndefined();
    expect(await m.repo.listarAvisosConductor('u-cond')).toEqual([]);
  });

  it('con una discrepancia también se marca (el reporte no es terminal)', async () => {
    const m = montar();
    await conDiscrepancia(m);
    expect(await m.repo.listarAvisosConductor('u-cond')).toHaveLength(1);
    await m.visto.execute(conductor, 's1');
    expect(await m.repo.listarAvisosConductor('u-cond')).toEqual([]);
  });

  it('si el cliente todavía no respondió no hay nada que ver → 409 REPORTE_NO_ADMITE_CAMBIOS', async () => {
    const m = montar();
    await conEnviado(m);
    expect(await codigoDe(m.visto.execute(conductor, 's1'))).toBe('REPORTE_NO_ADMITE_CAMBIOS');
  });

  it('sin reporte → 404; roles: cliente y administrador → 403, ajeno → 404', async () => {
    const m = montar();
    expect(await codigoDe(m.visto.execute(conductor, 's1'))).toBe('REPORTE_NO_ENCONTRADO');
    const d = montar();
    const { reporteId } = await conEnviado(d);
    await d.repo.responderReporte(reporteId, 'u-cli', { ...RESPUESTA, aceptar: true });
    expect(await codigoDe(d.visto.execute(cliente, 's1'))).toBe('PROHIBIDO');
    expect(await codigoDe(d.visto.execute(admin, 's1'))).toBe('PROHIBIDO');
    expect(await codigoDe(d.visto.execute(otroConductor, 's1'))).toBe('NO_ENCONTRADO');
    expect((await d.repo.obtenerReporte(reporteId))?.vistoConductorAt).toBeNull();
  });
});
