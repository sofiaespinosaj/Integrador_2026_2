import { autorizarAcceso, type Decision } from '../domain/reglas-captura.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import type { InspeccionesRepositorio, ServicioParaInspeccion } from './inspecciones.repositorio.js';

// HU13 — Ayudantes compartidos por los casos de uso de la inspección.

// Quién llama: el rol y el user id salen del TOKEN (nunca del cuerpo de la petición).
export interface Actor {
  rol: string;
  userId: string;
}

// Carga el servicio y comprueba que el actor puede leerlo (o escribir sobre él). Conductor ajeno o servicio inexistente → el MISMO
// 404 (no revela si existe); cliente, admin que escribe o cualquier otro rol → 403.
export async function cargarServicioAutorizado(
  repositorio: InspeccionesRepositorio,
  actor: Actor,
  servicioId: string,
  escritura: boolean,
): Promise<ServicioParaInspeccion> {
  const servicio = await repositorio.obtenerServicio(servicioId);
  const acceso = autorizarAcceso(actor, servicio ? { conductorUserId: servicio.conductorUserId } : null, escritura);
  if (acceso === 'PROHIBIDO') throw new ErrorInspeccion('PROHIBIDO');
  if (acceso === 'NO_ENCONTRADO' || !servicio) throw new ErrorInspeccion('NO_ENCONTRADO');
  return servicio;
}

// Convierte una decisión de las reglas puras en el error HTTP correspondiente.
export function exigir(decision: Decision): void {
  if (!decision.permitido) throw new ErrorInspeccion(decision.codigo);
}
