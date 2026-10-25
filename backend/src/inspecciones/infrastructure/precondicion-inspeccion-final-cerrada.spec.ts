import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { CambiarEstadoServicioUseCase } from '../../servicios/application/cambiar-estado-servicio.use-case.js';
import { MotorEstadosGateway, type CambioDeEstado } from '../../servicios/application/motor-estados.gateway.js';
import { PRECONDICIONES_TRANSICION } from '../../servicios/application/precondiciones-transicion.js';
import { MSG_INSPECCION_FINAL_NO_CERRADA } from '../../servicios/domain/mensajes-transicion.js';
import { ServiciosModule } from '../../servicios/servicios.module.js';
import { InspeccionesRepositorio } from '../application/inspecciones.repositorio.js';
import { InspeccionesModule } from '../inspecciones.module.js';
import { AlmacenFotosMemoria, InspeccionesRepositorioMemoria } from '../testing/repositorio-en-memoria.js';
import { AlmacenFotos } from '../application/almacen-fotos.js';
import { PrecondicionInspeccionFinalCerrada } from './precondicion-inspeccion-final-cerrada.js';

// HU18 · T24 · RH18-50, RH18-52, RH18-58, CA-17, CA-21. Candado hacia `vehiculo_entregado` EN EL BACKEND (capa 1; la capa 2 es el bloque
// ES425 de la migración C dentro de cambiar_estado_servicio). Precondición del gancho de HU09, con el patrón de PrecondicionReporteAceptado:
//  · SOLO el rol `conductor` y SOLO hacia `vehiculo_entregado`: necesita una inspección FINAL cerrada;
//  · el administrador conserva su transición con motivo y «sistema» no se afecta;
//  · si no se puede comprobar (la base falla), NO se deja pasar: el error se propaga y la transición no ocurre.
const SERVICIO = '11111111-1111-4111-8111-111111111111';
const CONDUCTOR_USER = '33333333-3333-4333-8333-333333333333';
const ADMIN = '22222222-2222-4222-8222-222222222222';

function escenario() {
  const repo = new InspeccionesRepositorioMemoria();
  repo.agregarServicio({ id: SERVICIO, estado: 'en_camino_regreso', conductorUserId: CONDUCTOR_USER });
  const llamadas: CambioDeEstado[] = [];
  const motor: MotorEstadosGateway = { cambiar: vi.fn(async (c: CambioDeEstado) => (llamadas.push(c), { resultado: 'cambiado' as const, estado: c.estadoDestino })) };
  const caso = new CambiarEstadoServicioUseCase(motor, [new PrecondicionInspeccionFinalCerrada(repo)]);
  const pasar = (rol: 'conductor' | 'admin' | 'sistema', extra: Partial<Parameters<CambiarEstadoServicioUseCase['execute']>[0]> = {}) =>
    caso.execute({
      servicioId: SERVICIO,
      estadoEsperado: 'en_camino_regreso',
      estadoDestino: 'vehiculo_entregado',
      rol,
      actorId: rol === 'admin' ? ADMIN : rol === 'conductor' ? CONDUCTOR_USER : null,
      ...(rol === 'admin' ? { motivo: 'Sin inspección final por una falla del teléfono' } : {}),
      ...extra,
    });
  return { repo, motor, llamadas, pasar };
}
const cerrarFinal = async (repo: InspeccionesRepositorioMemoria) => {
  const f = await repo.abrirInspeccion(SERVICIO, 'final');
  const ang = ['a', 'b', 'c'];
  for (const a of ang) await repo.confirmarToma((await repo.registrarToma({ inspeccionId: f.id, angulo: a, claveToma: a, ruta: a, metricas: null, aceptable: true, problemas: [], maxIntentos: 8 })).toma.id, 'u', false);
  await repo.cerrarInspeccion(f.id, 'u', ang, 1);
};

describe('la precondición', () => {
  it('es para el destino vehiculo_entregado', () => {
    expect(new PrecondicionInspeccionFinalCerrada(new InspeccionesRepositorioMemoria()).destino).toBe('vehiculo_entregado');
  });

  it('el mensaje no habla de la inicial ni del reporte', () => {
    expect(MSG_INSPECCION_FINAL_NO_CERRADA).toBe('Falta cerrar la inspección final del vehículo');
  });
});

describe('el CONDUCTOR (RH18-50)', () => {
  it('sin ninguna inspección final → 409 con el mensaje en español, y la transición NO llega a la base', async () => {
    const { pasar, motor } = escenario();
    const e = await pasar('conductor').catch((x) => x);
    expect(e).toBeInstanceOf(ConflictException);
    expect(e.message).toBe(MSG_INSPECCION_FINAL_NO_CERRADA);
    expect(motor.cambiar).not.toHaveBeenCalled();
  });

  it('con la final en curso → 409', async () => {
    const { pasar, repo, motor } = escenario();
    await repo.abrirInspeccion(SERVICIO, 'final');
    await expect(pasar('conductor')).rejects.toBeInstanceOf(ConflictException);
    expect(motor.cambiar).not.toHaveBeenCalled();
  });

  it('una inspección INICIAL cerrada NO sirve: hace falta la final', async () => {
    const { pasar, repo } = escenario();
    const ini = await repo.abrirInspeccion(SERVICIO);
    await repo.cerrarInspeccion(ini.id, 'u', [], 1);
    await expect(pasar('conductor')).rejects.toBeInstanceOf(ConflictException);
  });

  it('con la final cerrada pasa y llega a la base', async () => {
    const { pasar, repo, llamadas } = escenario();
    await cerrarFinal(repo);
    await expect(pasar('conductor')).resolves.toMatchObject({ resultado: 'cambiado', estado: 'vehiculo_entregado' });
    expect(llamadas.length).toBe(1);
  });

  it('FALLA CERRADO: si la comprobación falla, el error se propaga y la transición no ocurre', async () => {
    const { pasar, repo, motor } = escenario();
    repo.fallarEn('obtenerInspeccion', new Error('base caída'));
    await expect(pasar('conductor')).rejects.toThrow('base caída');
    expect(motor.cambiar).not.toHaveBeenCalled();
  });

  it('otros destinos del conductor no se afectan', async () => {
    const { pasar, motor, repo } = escenario();
    repo.cambiarEstadoServicio(SERVICIO, 'lavado_terminado');
    await expect(pasar('conductor', { estadoEsperado: 'lavado_terminado', estadoDestino: 'en_camino_regreso' })).resolves.toMatchObject({ resultado: 'cambiado' });
    expect(motor.cambiar).toHaveBeenCalledTimes(1);
    expect(repo.llamadas).not.toContain('obtenerInspeccion');
  });
});

describe('el administrador y el sistema (RH18-53)', () => {
  it('el admin pasa con motivo sin final cerrada (es la salida) y la precondición ni consulta', async () => {
    const { pasar, repo, llamadas } = escenario();
    await expect(pasar('admin')).resolves.toMatchObject({ resultado: 'cambiado' });
    expect(llamadas.length).toBe(1);
    expect(repo.llamadas).not.toContain('obtenerInspeccion');
  });

  it('el rol sistema no se afecta (la matriz solo le deja finalizar; aquí se prueba la precondición sola)', async () => {
    const { repo } = escenario();
    const precondicion = new PrecondicionInspeccionFinalCerrada(repo);
    await expect(precondicion.verificar({ servicioId: SERVICIO, origen: 'en_camino_regreso', destino: 'vehiculo_entregado', rol: 'sistema', actorId: null })).resolves.toBeUndefined();
    expect(repo.llamadas).not.toContain('obtenerInspeccion');
  });
});

describe('cableado sin ciclos de módulos (design §5.9)', () => {
  it('ServiciosModule e InspeccionesModule compilan juntos y la lista de precondiciones trae la de la final (y la del reporte)', async () => {
    const modulo = await Test.createTestingModule({ imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]), ServiciosModule, InspeccionesModule] })
      .overrideProvider(ConfigService)
      .useValue({ get: () => undefined, getOrThrow: () => 'https://x.supabase.test' })
      .overrideProvider(InspeccionesRepositorio)
      .useValue(new InspeccionesRepositorioMemoria())
      .overrideProvider(AlmacenFotos)
      .useValue(new AlmacenFotosMemoria())
      .compile();
    const lista = modulo.get<readonly { destino: string }[]>(PRECONDICIONES_TRANSICION, { strict: false });
    // HU19 agregó la tercera (reporte comparativo validado), también hacia vehiculo_entregado.
    expect(lista.map((p) => p.destino).sort()).toEqual(['en_camino_lavadero', 'vehiculo_entregado', 'vehiculo_entregado']);
    expect(lista.some((p) => p instanceof PrecondicionInspeccionFinalCerrada)).toBe(true);
    await modulo.close();
  });

  it('ningún archivo de producción de inspecciones/ importa el módulo de servicios, solo el tipo y el mensaje del gancho de HU09', () => {
    const raiz = resolve(__dirname, '..');
    const archivos = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? archivos(join(d, n)) : [join(d, n)]));
    const produccion = archivos(raiz).filter((r) => r.endsWith('.ts') && !r.endsWith('.spec.ts') && !r.replaceAll('\\', '/').includes('/testing/'));
    for (const ruta of produccion) {
      const importaciones = readFileSync(ruta, 'utf8').match(/from '[^']*servicios[^']*'/g) ?? [];
      for (const i of importaciones) {
        expect(i, ruta).toMatch(/precondiciones-transicion\.js'|mensajes-transicion\.js'/);
        expect(i, ruta).not.toMatch(/servicios\.module/);
      }
    }
  });
});
