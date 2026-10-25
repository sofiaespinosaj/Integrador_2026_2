import { readFileSync } from 'node:fs';
import { ConflictException } from '@nestjs/common';
import { CambiarEstadoServicioUseCase } from '../../servicios/application/cambiar-estado-servicio.use-case.js';
import { MotorEstadosGateway, type CambioDeEstado } from '../../servicios/application/motor-estados.gateway.js';
import { MSG_REPORTE_NO_ACEPTADO } from '../../servicios/domain/mensajes-transicion.js';
import { ErrorReporte } from '../application/errores-reporte.js';
import { ReportesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import { PrecondicionReporteAceptado } from './precondicion-reporte-aceptado.js';

// HU15 · T17 · RH15-43, RH15-44, RH15-46, RH15-48, RH15-69. Candado hacia `en_camino_lavadero` EN EL BACKEND (capa 1; la capa 2 es el bloque ES424 de la
// migración C dentro de cambiar_estado_servicio). Es una precondición del gancho que HU09 dejó para esto. Reglas:
//  · SOLO el rol `conductor` y SOLO hacia `en_camino_lavadero`: necesita un reporte ACEPTADO por el cliente;
//  · el administrador conserva su transición con motivo (es la salida cuando el cliente no responde) y «sistema» no se afecta;
//  · si no se puede comprobar (la base falla), NO se deja pasar: el error se propaga y la transición no ocurre.
const SERVICIO = '11111111-1111-4111-8111-111111111111';
const CONDUCTOR_USER = '33333333-3333-4333-8333-333333333333';
const ADMIN = '22222222-2222-4222-8222-222222222222';
const RESPUESTA = { aceptar: true, comentario: null, marcas: [], agregados: [], maxRondas: 3 };

function escenario() {
  const repo = new ReportesRepositorioMemoria(() => new Date('2026-10-16T08:00:00.000Z'));
  repo.agregarServicio({ id: SERVICIO, estado: 'inspeccion_inicial', conductorUserId: CONDUCTOR_USER, clienteUserId: 'u-cli' });
  repo.agregarInspeccion({ id: 'i1', servicioId: SERVICIO, estado: 'cerrada' });
  repo.agregarFoto({ id: 'f1', inspeccionId: 'i1', angulo: 'frontal', ruta: 'i1/a.jpg', estado: 'confirmada' });
  const llamadas: CambioDeEstado[] = [];
  const motor: MotorEstadosGateway = { cambiar: vi.fn(async (c: CambioDeEstado) => (llamadas.push(c), { resultado: 'cambiado' as const, estado: c.estadoDestino })) };
  const caso = new CambiarEstadoServicioUseCase(motor, [new PrecondicionReporteAceptado(repo)]);
  const pasar = (rol: 'conductor' | 'admin' | 'sistema', extra: Partial<Parameters<CambiarEstadoServicioUseCase['execute']>[0]> = {}) =>
    caso.execute({ servicioId: SERVICIO, estadoEsperado: 'inspeccion_inicial', estadoDestino: 'en_camino_lavadero', rol, actorId: rol === 'admin' ? ADMIN : CONDUCTOR_USER, motivo: null, ...extra });
  return { repo, motor, llamadas, pasar };
}

async function conReporte(repo: ReportesRepositorioMemoria, hasta: 'generando' | 'borrador' | 'enviado' | 'aceptado' | 'discrepancia') {
  const { reporte } = await repo.crearReporte('i1', hasta === 'generando');
  if (hasta === 'generando') return reporte.id;
  if (hasta === 'borrador') return reporte.id;
  await repo.enviarReporte(reporte.id, CONDUCTOR_USER);
  if (hasta === 'enviado') return reporte.id;
  await repo.responderReporte(reporte.id, 'u-cli', hasta === 'aceptado' ? RESPUESTA : { ...RESPUESTA, aceptar: false, comentario: 'no coincide' });
  return reporte.id;
}

describe('la precondición', () => {
  it('es para el destino en_camino_lavadero', () => {
    expect(new PrecondicionReporteAceptado(new ReportesRepositorioMemoria()).destino).toBe('en_camino_lavadero');
  });
});

describe('el CONDUCTOR (RH15-43, RH15-44)', () => {
  it('sin ningún reporte → 409 con el mensaje en español, y la transición NO llega a la base', async () => {
    const e = escenario();
    const error = await e.pasar('conductor').catch((x) => x);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.message).toBe(MSG_REPORTE_NO_ACEPTADO);
    expect(e.motor.cambiar).not.toHaveBeenCalled();
  });

  it.each(['generando', 'borrador', 'enviado', 'discrepancia'] as const)('con el reporte en «%s» → 409 y no pasa', async (hasta) => {
    const e = escenario();
    await conReporte(e.repo, hasta);
    await expect(e.pasar('conductor')).rejects.toBeInstanceOf(ConflictException);
    expect(e.motor.cambiar).not.toHaveBeenCalled();
  });

  it('con el reporte ACEPTADO por el cliente pasa (aun con correcciones del cliente), y la transición llega a la base tal cual', async () => {
    const e = escenario();
    await conReporte(e.repo, 'aceptado');
    await expect(e.pasar('conductor')).resolves.toEqual({ resultado: 'cambiado', estado: 'en_camino_lavadero' });
    expect(e.llamadas).toEqual([
      { servicioId: SERVICIO, estadoEsperado: 'inspeccion_inicial', estadoDestino: 'en_camino_lavadero', actorId: CONDUCTOR_USER, rol: 'conductor', motivo: null, conductorId: null },
    ]);
  });

  it('un reporte de OTRO servicio aceptado no sirve (se mira el vigente de ESTE servicio)', async () => {
    const e = escenario();
    e.repo.agregarServicio({ id: 's2', estado: 'inspeccion_inicial', conductorUserId: CONDUCTOR_USER, clienteUserId: 'u-cli2' });
    e.repo.agregarInspeccion({ id: 'i2', servicioId: 's2', estado: 'cerrada' });
    e.repo.agregarFoto({ id: 'g1', inspeccionId: 'i2', angulo: 'frontal', ruta: 'i2/a.jpg', estado: 'confirmada' });
    const otro = (await e.repo.crearReporte('i2', false)).reporte;
    await e.repo.enviarReporte(otro.id, CONDUCTOR_USER);
    await e.repo.responderReporte(otro.id, 'u-cli2', RESPUESTA);
    await expect(e.pasar('conductor')).rejects.toBeInstanceOf(ConflictException);
  });

  it('SI NO SE PUEDE COMPROBAR (la base falla), NO pasa: el error se propaga y la transición no ocurre', async () => {
    const e = escenario();
    e.repo.fallarEn('obtenerReporteVigente', new ErrorReporte('NO_DISPONIBLE'));
    const error = await e.pasar('conductor').catch((x) => x);
    expect(error).toBeInstanceOf(ErrorReporte);
    expect(e.motor.cambiar).not.toHaveBeenCalled();
  });

  it('la regla vale para este destino y no para los demás: avanzar desde en_camino_lavadero no consulta el reporte', async () => {
    const e = escenario();
    await e.pasar('conductor', { estadoEsperado: 'en_camino_lavadero', estadoDestino: 'en_lavadero' });
    expect(e.motor.cambiar).toHaveBeenCalledTimes(1);
    expect(e.repo.llamadas).not.toContain('obtenerReporteVigente');
  });
});

describe('el ADMINISTRADOR conserva su salida con motivo (RH15-46)', () => {
  const MOTIVO = 'Cliente sin respuesta tras 24 h, autorizado por teléfono';

  it('sin reporte aceptado pasa con un motivo de al menos 10 caracteres, y no se consulta el reporte', async () => {
    const e = escenario();
    await conReporte(e.repo, 'enviado');
    e.repo.llamadas.length = 0;
    await expect(e.pasar('admin', { motivo: MOTIVO })).resolves.toMatchObject({ resultado: 'cambiado' });
    expect(e.llamadas[0]).toMatchObject({ rol: 'admin', actorId: ADMIN, motivo: MOTIVO });
    expect(e.repo.llamadas).not.toContain('obtenerReporteVigente');
  });

  it('desde los demás orígenes que ya tenía (por ejemplo conductor_asignado) sigue pasando, siempre con motivo', async () => {
    const e = escenario();
    await expect(e.pasar('admin', { estadoEsperado: 'conductor_asignado', motivo: MOTIVO })).resolves.toMatchObject({ resultado: 'cambiado' });
  });

  it('sin motivo sigue siendo un 400 de HU09 (el candado nuevo no lo cambia)', async () => {
    const e = escenario();
    await expect(e.pasar('admin', { motivo: null })).rejects.toMatchObject({ status: 400 });
  });

  it('el rol «sistema» no se afecta por esta precondición', async () => {
    const e = escenario();
    const precondicion = new PrecondicionReporteAceptado(e.repo);
    await expect(precondicion.verificar({ servicioId: SERVICIO, origen: 'inspeccion_inicial', destino: 'en_camino_lavadero', rol: 'sistema', actorId: null })).resolves.toBeUndefined();
  });
});

describe('cableado en el módulo de servicios (RH15-69)', () => {
  const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');

  it('ServiciosModule enchufa la precondición en el gancho de HU09 (ya no es una lista vacía) e importa el módulo del reporte', () => {
    const modulo = leer('../../servicios/servicios.module.ts');
    expect(modulo).not.toMatch(/provide: PRECONDICIONES_TRANSICION, useValue: \[\]/);
    // HU19 agregó la tercera precondición (reporte comparativo validado) a la misma lista.
    expect(modulo).toMatch(
      /provide: PRECONDICIONES_TRANSICION,\s*useFactory: \(\s*reporteAceptado: PrecondicionReporteAceptado,\s*inspeccionFinal: PrecondicionInspeccionFinalCerrada,\s*reporteComparativo: PrecondicionReporteComparativoValidado,?\s*\) => \[\s*reporteAceptado,\s*inspeccionFinal,\s*reporteComparativo,?\s*\]/,
    );
    expect(modulo).toContain('ReportesInicialModule');
  });

  it('el módulo del reporte EXPORTA la precondición (y nada más que lo necesario)', () => {
    const modulo = leer('../reportes-inicial.module.ts');
    expect(modulo).toMatch(/exports: \[PrecondicionReporteAceptado\]/);
  });

  it('la matriz de transiciones y las pruebas de HU09 no se tocan (la precondición solo añade una regla)', () => {
    const matriz = leer('../../servicios/domain/matriz-transiciones.ts');
    expect(matriz).not.toMatch(/reporte/i);
  });
});
