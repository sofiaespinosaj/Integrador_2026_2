import { ErrorComparativo } from './errores-comparativo.js';
import { ComparativosRepositorio, type ReporteRegistro, type ServicioParaComparativo } from './comparativos.repositorio.js';

// HU19 · T29 · requirements §7 — La tabla de acceso del reporte comparativo. Regla única, que se aplica SIEMPRE en este orden:
//   (1) ajeno o inexistente → 404 (no revela si existe): el conductor ajeno, el cliente ajeno y el servicio que no existe dan el MISMO 404 con el mismo cuerpo;
//   (2) rol equivocado sobre su propio servicio → 403;
//   (3) el estado equivocado → 409 (lo decide cada caso de uso, después de esto).
// El administrador ve cualquier servicio y solo escribe en «resolver» (19-B).

// Quién llama: el rol y el user id salen del TOKEN (nunca del cuerpo de la petición).
export interface Actor {
  rol: string;
  userId: string;
}

// «conductor»: operaciones del conductor asignado · «cliente»: operaciones del cliente dueño · «admin»: operaciones del administrador ·
// «lectura»: leer (conductor, cliente o administrador).
export type OperacionComparativo = 'conductor' | 'cliente' | 'admin' | 'lectura';
export type ResultadoAcceso = 'OK' | 'NO_ENCONTRADO' | 'PROHIBIDO';

type Propietarios = Pick<ServicioParaComparativo, 'conductorUserId' | 'clienteUserId'>;

export function autorizarAccesoComparativo(actor: Actor, servicio: Propietarios | null, operacion: OperacionComparativo): ResultadoAcceso {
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
  if (operacion === 'cliente') return esSuCliente ? 'OK' : 'PROHIBIDO';
  return rol === 'admin' ? 'OK' : 'PROHIBIDO';
}

// Carga el servicio y comprueba que el actor puede hacer la operación. Devuelve el servicio o lanza el error que corresponde.
export async function cargarServicioAutorizado(
  repositorio: ComparativosRepositorio,
  actor: Actor,
  servicioId: string,
  operacion: OperacionComparativo,
): Promise<ServicioParaComparativo> {
  const servicio = await repositorio.obtenerServicio(servicioId);
  const acceso = autorizarAccesoComparativo(actor, servicio, operacion);
  if (acceso === 'PROHIBIDO') throw new ErrorComparativo('PROHIBIDO');
  if (acceso === 'NO_ENCONTRADO' || !servicio) throw new ErrorComparativo('NO_ENCONTRADO');
  return servicio;
}

// El reporte del servicio; si todavía no hay ninguno, 404. NUNCA lo crea (la lectura no crea el reporte, RH19-10).
export async function cargarReporteDelServicio(repositorio: ComparativosRepositorio, servicioId: string): Promise<ReporteRegistro> {
  const reporte = await repositorio.obtenerReporteDeServicio(servicioId);
  if (!reporte) throw new ErrorComparativo('REPORTE_NO_ENCONTRADO');
  return reporte;
}

// Un reporte que se está generando todavía no admite la auditoría del conductor; uno ya confirmado o posterior, tampoco.
export function exigirBorrador(reporte: Pick<ReporteRegistro, 'estado'>): void {
  if (reporte.estado === 'generando') throw new ErrorComparativo('REPORTE_GENERANDO');
  if (reporte.estado !== 'borrador_ia' && reporte.estado !== 'borrador_manual') throw new ErrorComparativo('REPORTE_NO_ADMITE_CAMBIOS');
}
