// HU08 – Controlador para la aceptación y rechazo de ofertas de asignación de conductores.
// Endpoints aprobados:
//   POST /asignaciones/:id/aceptar
//   POST /asignaciones/:id/rechazar
//
// Mecanismo First-Come, First-Served:
//   1. Lock optimista en Redis con Lua script (SETNX service:{id}:winner conductorId EX 120)
//   2. Transacción/CAS en base de datos: UPDATE servicios SET estado = 'conductor_asignado',
//      conductor_id = :conductorId WHERE id = :id AND estado = 'solicitado'
//   3. Si rowCount = 0, se revierte el lock de Redis y se responde 409 Conflict.
//   4. Si tiene éxito, se emite broadcast a Supabase en asignaciones_estado.

import {
  Controller,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { CurrentUser } from '../../auth/presentation/decorators/current-user.decorator.js';
import { Roles } from '../../auth/presentation/decorators/roles.decorator.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { AsignacionService } from '../application/asignacion.service.js';
import { AsignacionBroadcastGateway } from '../application/asignacion-broadcast.gateway.js';

const uuidPipe = new ParseUUIDPipe({
  exceptionFactory: () => new BadRequestException('Identificador de servicio no válido'),
});

@Controller('asignaciones')
@Roles('conductor')
export class AsignacionController {
  private readonly logger = new Logger(AsignacionController.name);
  private readonly admin: SupabaseClient;

  constructor(
    private readonly asignacionService: AsignacionService,
    private readonly broadcast: AsignacionBroadcastGateway,
    config: ConfigService,
  ) {
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  /**
   * POST /asignaciones/:id/aceptar
   * El conductor intenta adjudicarse el servicio.
   * Devuelve 200 con { ok: true, estado: 'conductor_asignado' } o 409 si otro conductor ganó la carrera.
   */
  @Post(':id/aceptar')
  @HttpCode(HttpStatus.OK)
  async aceptar(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) servicioId: string,
  ) {
    return this.procesarAceptacion(user, servicioId);
  }

  // Alias compatible con rutas previas
  @Post(':id/aceptar-asignacion')
  @HttpCode(HttpStatus.OK)
  async aceptarAlias(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) servicioId: string,
  ) {
    return this.procesarAceptacion(user, servicioId);
  }

  /**
   * POST /asignaciones/:id/rechazar
   * El conductor declina la oferta. Se elimina del pool en Redis y no afecta el servicio.
   */
  @Post(':id/rechazar')
  @HttpCode(HttpStatus.OK)
  async rechazar(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) servicioId: string,
  ) {
    return this.procesarRechazo(user, servicioId);
  }

  // Alias compatible con rutas previas
  @Post(':id/rechazar-asignacion')
  @HttpCode(HttpStatus.OK)
  async rechazarAlias(
    @CurrentUser() user: AuthUser,
    @Param('id', uuidPipe) servicioId: string,
  ) {
    return this.procesarRechazo(user, servicioId);
  }

  private async procesarAceptacion(user: AuthUser, servicioId: string) {
    // 1. Obtener id del conductor en la tabla `conductores`
    const conductorId = await this.obtenerConductorId(user.id);
    if (!conductorId) {
      throw new NotFoundException('No se encontró perfil de conductor para este usuario');
    }

    // 2. Primera capa: Lock optimista First-Come, First-Served en Redis con Lua script (SETNX)
    const ganoLock = await this.asignacionService.tryAcquireWinner(servicioId, conductorId);
    if (!ganoLock) {
      this.logger.warn(`Conductor ${conductorId} perdió la carrera para el servicio ${servicioId}`);
      throw new ConflictException('Este servicio ya fue asignado a otro conductor');
    }

    // 3. Segunda capa: Persistencia atómica en Base de Datos (CAS: WHERE estado = 'solicitado')
    // El trigger registrar_cambio_estado en PostgreSQL registra automáticamente en historial_estados
    const { data: updatedRows, error } = await this.admin
      .from('servicios')
      .update({
        estado: 'conductor_asignado',
        conductor_id: conductorId,
      })
      .eq('id', servicioId)
      .eq('estado', 'solicitado')
      // HU21: solo un servicio con el pago aprobado se puede asignar (el cron solo los ofrece a ellos, pero el id de un
      // servicio sin pagar es visible para los conductores y no debe poder aceptarse por esta ruta).
      .eq('estado_pago', 'pagado')
      .select('id, estado, conductor_id');

    if (error || !updatedRows || updatedRows.length === 0) {
      // Revertir lock en Redis si la base de datos detectó que el estado ya cambió
      await this.asignacionService.revertirWinner(servicioId);
      this.logger.warn(`Actualización DB fallida para servicio ${servicioId}: ya no está en solicitado o no tiene el pago aprobado`);
      throw new ConflictException('El servicio ya no está disponible para asignación');
    }

    // 4. Limpiar llaves efímeras en Redis y notificar por Supabase Realtime
    await this.asignacionService.limpiar(servicioId);

    // Broadcast en tiempo real para cliente y conductor en canal asignaciones_estado
    await this.broadcast.broadcastEstado({
      servicioId,
      nuevoEstado: 'conductor_asignado',
      conductorId,
    });

    this.logger.log(`Servicio ${servicioId} exitosamente asignado a conductor ${conductorId}`);

    // HU10: correo de confirmación al cliente. Disparo asíncrono desacoplado (sin await):
    // no retrasa ni hace fallar la respuesta HTTP al conductor si el envío falla.
    void Promise.resolve()
      .then(() => this.asignacionService.notificarClienteConductorAsignado(servicioId, conductorId))
      .catch((err: unknown) => {
        this.logger.error(
          `[HU10] Error enviando correo al cliente para servicio ${servicioId}: ${(err as Error)?.message}`,
          (err as Error)?.stack,
        );
      });

    return {
      ok: true,
      resultado: 'asignado',
      estado: 'conductor_asignado',
      servicioId,
      conductorId,
    };
  }

  private async procesarRechazo(user: AuthUser, servicioId: string) {
    const conductorId = await this.obtenerConductorId(user.id);
    if (conductorId) {
      await this.asignacionService.rechazarOferta(servicioId, conductorId);
    }
    return { ok: true, rechazado: true };
  }

  private async obtenerConductorId(userId: string): Promise<string | null> {
    const { data } = await this.admin
      .from('conductores')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();
    return (data as { id: string } | null)?.id ?? null;
  }
}
