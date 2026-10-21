import { autorizarAcceso, type Decision } from '../domain/reglas-captura.js';
import type { TipoInspeccion } from '../domain/tipo-inspeccion.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import type { InspeccionesRepositorio, InspeccionRegistro, ServicioParaInspeccion, TomaRegistro } from './inspecciones.repositorio.js';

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
// HU18: para la inspección FINAL el estado inválido tiene su propio código (su mensaje no habla de la inicial).
export function exigir(decision: Decision, tipo: TipoInspeccion = 'inicial'): void {
  if (decision.permitido) return;
  if (tipo === 'final' && decision.codigo === 'ESTADO_SERVICIO_INVALIDO') throw new ErrorInspeccion('ESTADO_SERVICIO_INVALIDO_FINAL');
  throw new ErrorInspeccion(decision.codigo);
}

// La toma `fotoId` debe pertenecer a la inspección DEL SERVICIO de la URL. Si no existe, no hay inspección o es de otro servicio
// (aunque el conductor sea el mismo) → el MISMO 404 que un servicio inexistente (RF-56): no se revela qué existe.
export async function cargarTomaDelServicio(
  repositorio: InspeccionesRepositorio,
  servicioId: string,
  fotoId: string,
  tipo: TipoInspeccion = 'inicial',
): Promise<{ inspeccion: InspeccionRegistro; toma: TomaRegistro }> {
  const inspeccion = await repositorio.obtenerInspeccion(servicioId, tipo);
  if (!inspeccion) throw new ErrorInspeccion('NO_ENCONTRADO');
  const toma = await repositorio.obtenerToma(fotoId);
  if (!toma || toma.inspeccionId !== inspeccion.id) throw new ErrorInspeccion('NO_ENCONTRADO');
  return { inspeccion, toma };
}
