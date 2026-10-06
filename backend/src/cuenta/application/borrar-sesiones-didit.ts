import type { Logger } from '@nestjs/common';
import { CuentaRepository } from './cuenta.repository.js';
import { DiditBorradoGateway } from './didit-borrado.gateway.js';

// Mejor esfuerzo, compartido por la eliminación y la revocación de la autorización biométrica: un fallo de Didit NO bloquea
// la operación. Los ids de sesión pendientes ya están guardados en la solicitud (los registró la función SQL antes de borrar
// filas) y la tarea programada los reintenta hasta confirmar. Solo registra la solicitud y un código corto, nunca ids de sesión.
export async function borrarSesionesDeSolicitud(
  repo: CuentaRepository,
  didit: DiditBorradoGateway,
  logger: Logger,
  solicitudId: string,
): Promise<void> {
  let sesiones: string[];
  try {
    sesiones = await repo.sesionesPendientes(solicitudId);
  } catch {
    return;
  }
  let fallo: string | null = null;
  for (const sesion of sesiones) {
    try {
      await didit.borrarSesion(sesion);
      await repo.confirmarSesionDidit(solicitudId, sesion);
    } catch (error) {
      fallo = (error instanceof Error ? error.message : String(error)).slice(0, 200);
    }
  }
  if (fallo !== null) {
    await repo.falloDidit(solicitudId, fallo).catch(() => undefined);
    logger.warn(`Didit no confirmó todos los borrados de la solicitud ${solicitudId} (${fallo})`);
  }
}
