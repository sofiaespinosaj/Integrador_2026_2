import type { Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { BandejaNotificaciones, type NotificacionGuardada } from './notificador-reporte.js';

// HU15 · D13 · RH15-81 — La bandeja de notificaciones del usuario (cualquier rol): solo las suyas, más nuevas primero, y marcar una como leída. No se borran.
const LIMITE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ListarNotificacionesUseCase {
  constructor(private readonly bandeja: BandejaNotificaciones) {}

  execute(actor: Actor): Promise<NotificacionGuardada[]> {
    return this.bandeja.listar(actor.userId, LIMITE);
  }
}

export class MarcarNotificacionLeidaUseCase {
  constructor(private readonly bandeja: BandejaNotificaciones) {}

  async execute(actor: Actor, id: string): Promise<void> {
    if (typeof id !== 'string' || !UUID.test(id)) throw new ErrorReporte('NOTIFICACION_NO_ENCONTRADA');
    if (!(await this.bandeja.marcarLeida(actor.userId, id))) throw new ErrorReporte('NOTIFICACION_NO_ENCONTRADA');
  }
}
