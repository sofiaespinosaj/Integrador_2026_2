import { Injectable, Logger, Optional } from '@nestjs/common';
import { SupabasePqrsRepositorio } from '../infrastructure/supabase-pqrs.repositorio.js';
import { TwilioNotificationService } from '../../verificaciones/twilio-notification.service.js';
import type { CrearPqrsDto } from '../presentation/dto/crear-pqrs.dto.js';
import type { ActualizarPqrsAdminDto } from '../presentation/dto/actualizar-pqrs-admin.dto.js';
import type { ConsultarPqrsDto } from '../presentation/dto/consultar-pqrs.dto.js';
import type { Pqrs, PqrsDetalleAdmin } from '../domain/pqrs.js';

@Injectable()
export class PqrsService {
  private readonly logger = new Logger(PqrsService.name);

  constructor(
    private readonly repositorio: SupabasePqrsRepositorio,
    @Optional() private readonly notificaciones?: TwilioNotificationService,
  ) {}

  async crear(usuarioId: string, dto: CrearPqrsDto): Promise<Pqrs> {
    const nuevaPqrs = await this.repositorio.crear(usuarioId, dto);

    if (this.notificaciones) {
      this.repositorio
        .obtenerContextoNotificacion(usuarioId, nuevaPqrs.servicio_id)
        .then((ctx) =>
          this.notificaciones!.notificarNuevaPqrsAlAdmin({
            radicado: nuevaPqrs.radicado,
            tipo: nuevaPqrs.tipo,
            asunto: nuevaPqrs.asunto,
            descripcion: nuevaPqrs.descripcion,
            solicitanteNombre: ctx.solicitanteNombre,
            solicitanteEmail: ctx.solicitanteEmail,
            servicioResumen: ctx.servicioResumen,
          }),
        )
        .catch((err) => {
          this.logger.error(`Error enviando notificación de PQRS #${nuevaPqrs.radicado} al admin: ${err?.message}`);
        });
    }

    return nuevaPqrs;
  }

  async listarPorUsuario(usuarioId: string): Promise<Pqrs[]> {
    return this.repositorio.listarPorUsuario(usuarioId);
  }

  async obtenerPorIdYUsuario(id: string, usuarioId: string): Promise<Pqrs> {
    return this.repositorio.obtenerPorIdYUsuario(id, usuarioId);
  }

  async listarServiciosAsociables(usuarioId: string) {
    return this.repositorio.listarServiciosAsociables(usuarioId);
  }

  async adminListar(filtros: ConsultarPqrsDto): Promise<{ items: PqrsDetalleAdmin[]; total: number }> {
    return this.repositorio.adminListar(filtros);
  }

  async adminObtenerDetalle(id: string): Promise<PqrsDetalleAdmin> {
    return this.repositorio.adminObtenerDetalle(id);
  }

  async adminActualizar(id: string, dto: ActualizarPqrsAdminDto): Promise<PqrsDetalleAdmin> {
    const pqrsActualizada = await this.repositorio.adminActualizar(id, dto);

    if (this.notificaciones && pqrsActualizada.usuario?.email) {
      const nombreUsuario =
        [pqrsActualizada.usuario.nombre, pqrsActualizada.usuario.apellido].filter(Boolean).join(' ').trim() ||
        'Usuario';
      this.notificaciones
        .notificarActualizacionPqrsAlUsuario({
          radicado: pqrsActualizada.radicado,
          tipo: pqrsActualizada.tipo,
          asunto: pqrsActualizada.asunto,
          estado: pqrsActualizada.estado,
          respuestaAdmin: pqrsActualizada.respuesta_admin,
          destinatarioEmail: pqrsActualizada.usuario.email,
          destinatarioNombre: nombreUsuario,
        })
        .catch((err) => {
          this.logger.error(
            `Error enviando notificación al usuario de PQRS #${pqrsActualizada.radicado}: ${err?.message}`,
          );
        });
    }

    return pqrsActualizada;
  }
}
