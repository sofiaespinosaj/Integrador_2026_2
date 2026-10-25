import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { CambiarEstadoServicioUseCase } from '../../servicios/application/cambiar-estado-servicio.use-case.js';
import type { CambioDeEstado, MotorEstadosGateway } from '../../servicios/application/motor-estados.gateway.js';
import type { PrecondicionTransicion } from '../../servicios/application/precondiciones-transicion.js';
import { MSG_INSPECCION_FINAL_NO_CERRADA, MSG_REPORTE_COMPARATIVO_NO_VALIDADO } from '../../servicios/domain/mensajes-transicion.js';
import { ConfirmarReporteUseCase } from '../application/casos-de-uso.js';
import { ResolverDesacuerdoUseCase, ResponderReporteUseCase } from '../application/casos-de-uso-validacion.js';
import { RepositorioComparativosEnMemoria } from '../testing/repositorio-en-memoria.js';
import { PrecondicionReporteComparativoValidado } from './precondicion-reporte-comparativo-validado.js';

// HU19 · T55 · RH19-50 a RH19-54, CA 33 — Candado hacia `vehiculo_entregado` EN EL BACKEND (capa 1; la capa 2 es el bloque ES426 de la migración E, dentro de
// cambiar_estado_servicio): el conductor no entrega el vehículo sin el reporte comparativo VALIDADO por el cliente o RESUELTO por el administrador. Precondición
// del gancho de HU09, con el mismo patrón que las de HU15 y HU18:
//  · SOLO el rol `conductor`; el administrador conserva su transición con motivo y «sistema» no se afecta;
//  · FALLA CERRADO: sin reporte, en borrador, confirmado o con desacuerdo ⇒ 409; si no se puede comprobar, también 409.
const SERVICIO = 's1';
const CONDUCTOR_USER = 'conductor-de-s1';
const CLIENTE_USER = 'usuario-cliente-de-s1';
const ADMIN = 'admin-1';

async function escenario(hasta: 'sin_reporte' | 'borrador' | 'confirmado' | 'validado' | 'desacuerdo' | 'resuelto') {
  const repo = new RepositorioComparativosEnMemoria();
  repo.sembrar({ id: SERVICIO, angulos: [{ angulo: 'frontal', resultado: 'comparable' }] });
  repo.sembrarAdministrador(ADMIN);
  const conductor = { rol: 'conductor', userId: CONDUCTOR_USER };
  if (hasta !== 'sin_reporte') {
    const id = (await repo.crearReporte(SERVICIO, ['frontal'], false)).reporteId!;
    if (hasta !== 'borrador') {
      await repo.marcarAngulosSinDiferencias(id, CONDUCTOR_USER);
      await new ConfirmarReporteUseCase(repo).execute(conductor, SERVICIO);
    }
    const cliente = { rol: 'cliente', userId: CLIENTE_USER };
    if (hasta === 'validado') await new ResponderReporteUseCase(repo).execute(cliente, SERVICIO, { decision: 'validar' });
    if (hasta === 'desacuerdo' || hasta === 'resuelto') await new ResponderReporteUseCase(repo).execute(cliente, SERVICIO, { decision: 'desacuerdo', comentario: 'no' });
    if (hasta === 'resuelto') await new ResolverDesacuerdoUseCase(repo).execute({ rol: 'admin', userId: ADMIN }, SERVICIO, { motivo: 'Motivo suficientemente largo' });
  }
  const llamadas: CambioDeEstado[] = [];
  const motor: MotorEstadosGateway = { cambiar: vi.fn(async (c: CambioDeEstado) => (llamadas.push(c), { resultado: 'cambiado' as const, estado: c.estadoDestino })) };
  const precondicion = new PrecondicionReporteComparativoValidado(repo);
  const caso = new CambiarEstadoServicioUseCase(motor, [precondicion]);
  const pasar = (rol: 'conductor' | 'admin') =>
    caso.execute({
      servicioId: SERVICIO,
      estadoEsperado: 'en_camino_regreso',
      estadoDestino: 'vehiculo_entregado',
      rol,
      actorId: rol === 'admin' ? ADMIN : CONDUCTOR_USER,
      ...(rol === 'admin' ? { motivo: 'Entrega con bypass por falta de respuesta del cliente' } : {}),
    });
  return { repo, motor, llamadas, pasar, precondicion };
}

describe('la precondición', () => {
  it('es para el destino vehiculo_entregado y el mensaje habla del reporte comparativo, no de la inspección ni del reporte inicial', async () => {
    const { precondicion } = await escenario('borrador');
    expect(precondicion.destino).toBe('vehiculo_entregado');
    expect(MSG_REPORTE_COMPARATIVO_NO_VALIDADO).toBe('Falta que el cliente valide el reporte comparativo o que administración lo resuelva');
    expect(MSG_REPORTE_COMPARATIVO_NO_VALIDADO).not.toBe(MSG_INSPECCION_FINAL_NO_CERRADA);
  });
});

describe('el CONDUCTOR (RH19-50)', () => {
  it.each(['sin_reporte', 'borrador', 'confirmado', 'desacuerdo'] as const)('con el reporte «%s» → 409 con el mensaje en español, y la transición NO llega a la base', async (hasta) => {
    const { pasar, motor } = await escenario(hasta);
    const e = await pasar('conductor').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ConflictException);
    expect((e as ConflictException).message).toBe(MSG_REPORTE_COMPARATIVO_NO_VALIDADO);
    expect(motor.cambiar).not.toHaveBeenCalled();
  });

  it.each(['validado', 'resuelto'] as const)('con el reporte «%s» pasa y llega a la base', async (hasta) => {
    const { pasar, llamadas } = await escenario(hasta);
    await expect(pasar('conductor')).resolves.toMatchObject({ resultado: 'cambiado', estado: 'vehiculo_entregado' });
    expect(llamadas).toHaveLength(1);
  });

  it('FALLA CERRADO: si no se puede comprobar (la base falla), 409 y la transición no ocurre', async () => {
    const { pasar, motor, repo } = await escenario('validado');
    vi.spyOn(repo, 'obtenerReporteDeServicio').mockRejectedValue(new Error('base caída'));
    const e = await pasar('conductor').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ConflictException);
    expect(motor.cambiar).not.toHaveBeenCalled();
  });

  it('otros destinos del conductor no se afectan', async () => {
    const { motor, repo } = await escenario('borrador');
    const consulta = vi.spyOn(repo, 'obtenerReporteDeServicio');
    const caso = new CambiarEstadoServicioUseCase(motor, [new PrecondicionReporteComparativoValidado(repo)]);
    await expect(caso.execute({ servicioId: SERVICIO, estadoEsperado: 'lavado_terminado', estadoDestino: 'en_camino_regreso', rol: 'conductor', actorId: CONDUCTOR_USER })).resolves.toMatchObject({ resultado: 'cambiado' });
    expect(consulta).not.toHaveBeenCalled();
  });
});

describe('el administrador y el sistema (RH19-53)', () => {
  it('el administrador pasa con motivo sin reporte validado (es la salida) y la precondición ni consulta', async () => {
    const { pasar, repo, llamadas } = await escenario('desacuerdo');
    const consulta = vi.spyOn(repo, 'obtenerReporteDeServicio');
    await expect(pasar('admin')).resolves.toMatchObject({ resultado: 'cambiado' });
    expect(llamadas).toHaveLength(1);
    expect(consulta).not.toHaveBeenCalled();
  });

  it('el rol sistema no se afecta', async () => {
    const { precondicion, repo } = await escenario('borrador');
    const consulta = vi.spyOn(repo, 'obtenerReporteDeServicio');
    await expect(precondicion.verificar({ servicioId: SERVICIO, origen: 'en_camino_regreso', destino: 'vehiculo_entregado', rol: 'sistema', actorId: null })).resolves.toBeUndefined();
    expect(consulta).not.toHaveBeenCalled();
  });
});

describe('el orden de los candados', () => {
  it('con la inspección final sin cerrar el conductor recibe PRIMERO el mensaje de la final; con la final cerrada, el del reporte comparativo', async () => {
    const { motor, repo } = await escenario('borrador');
    let finalCerrada = false;
    const deLaFinal: PrecondicionTransicion = {
      destino: 'vehiculo_entregado',
      verificar: async (c) => {
        if (c.rol === 'conductor' && !finalCerrada) throw new ConflictException(MSG_INSPECCION_FINAL_NO_CERRADA);
      },
    };
    const caso = new CambiarEstadoServicioUseCase(motor, [deLaFinal, new PrecondicionReporteComparativoValidado(repo)]);
    const pedir = () => caso.execute({ servicioId: SERVICIO, estadoEsperado: 'en_camino_regreso', estadoDestino: 'vehiculo_entregado', rol: 'conductor', actorId: CONDUCTOR_USER });
    expect(((await pedir().catch((x: unknown) => x)) as ConflictException).message).toBe(MSG_INSPECCION_FINAL_NO_CERRADA);
    finalCerrada = true;
    expect(((await pedir().catch((x: unknown) => x)) as ConflictException).message).toBe(MSG_REPORTE_COMPARATIVO_NO_VALIDADO);
  });
});
