import { ErrorReporte } from './errores-reporte.js';
import { ReportesRepositorio, type ReporteRegistro, type ServicioParaReporte } from './reportes.repositorio.js';

// HU15 · T10 — Ayudantes compartidos por los casos de uso del reporte: la tabla de acceso (requirements §2.10).
// Regla única, que se aplica SIEMPRE en este orden: (1) ajeno o inexistente → 404 (no revela si existe); (2) rol equivocado sobre su propio
// servicio → 403; (3) el estado equivocado → 409 (lo decide cada caso de uso, después de esto).

// Quién llama: el rol y el user id salen del TOKEN (nunca del cuerpo de la petición).
export interface Actor {
  rol: string;
  userId: string;
}

// «conductor»: operaciones del conductor asignado · «cliente»: operaciones del cliente dueño · «lectura»: leer (conductor, cliente o admin).
export type OperacionReporte = 'conductor' | 'cliente' | 'lectura';
export type ResultadoAcceso = 'OK' | 'NO_ENCONTRADO' | 'PROHIBIDO';

type Propietarios = Pick<ServicioParaReporte, 'conductorUserId' | 'clienteUserId'>;

export function autorizarAccesoReporte(actor: Actor, servicio: Propietarios | null, operacion: OperacionReporte): ResultadoAcceso {
  const { rol, userId } = actor;
  // Un rol que no es ninguno de los tres nunca puede nada.
  if (rol !== 'conductor' && rol !== 'cliente' && rol !== 'admin') return 'PROHIBIDO';
  if (!servicio) return 'NO_ENCONTRADO';

  const esSuConductor = rol === 'conductor' && userId !== '' && servicio.conductorUserId === userId;
  const esSuCliente = rol === 'cliente' && userId !== '' && servicio.clienteUserId === userId;
  // El administrador ve cualquier servicio; el conductor y el cliente, solo el suyo (si no, es como si no existiera).
  if (rol !== 'admin' && !esSuConductor && !esSuCliente) return 'NO_ENCONTRADO';

  if (operacion === 'lectura') return 'OK';
  if (operacion === 'conductor') return esSuConductor ? 'OK' : 'PROHIBIDO';
  return esSuCliente ? 'OK' : 'PROHIBIDO';
}

// Carga el servicio y comprueba que el actor puede hacer la operación. Devuelve el servicio o lanza el error que corresponde.
export async function cargarServicioAutorizado(
  repositorio: ReportesRepositorio,
  actor: Actor,
  servicioId: string,
  operacion: OperacionReporte,
): Promise<ServicioParaReporte> {
  const servicio = await repositorio.obtenerServicio(servicioId);
  const acceso = autorizarAccesoReporte(actor, servicio, operacion);
  if (acceso === 'PROHIBIDO') throw new ErrorReporte('PROHIBIDO');
  if (acceso === 'NO_ENCONTRADO' || !servicio) throw new ErrorReporte('NO_ENCONTRADO');
  return servicio;
}

// El reporte vigente (no «reemplazado») del servicio; si todavía no hay ninguno, 404.
export async function cargarReporteVigente(repositorio: ReportesRepositorio, servicioId: string): Promise<ReporteRegistro> {
  const reporte = await repositorio.obtenerReporteVigente(servicioId);
  if (!reporte) throw new ErrorReporte('REPORTE_NO_ENCONTRADO');
  return reporte;
}

// Un reporte que se está generando todavía no admite la auditoría del conductor.
export function exigirBorrador(reporte: Pick<ReporteRegistro, 'estado'>): void {
  if (reporte.estado === 'generando') throw new ErrorReporte('REPORTE_GENERANDO');
  if (reporte.estado !== 'borrador_ia' && reporte.estado !== 'borrador_manual') throw new ErrorReporte('REPORTE_NO_ADMITE_CAMBIOS');
}
