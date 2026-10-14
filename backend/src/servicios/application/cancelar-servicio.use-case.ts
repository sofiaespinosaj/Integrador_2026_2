import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  CODIGO_CANCELACION_CAMBIO,
  MSG_CANCELACION_CAMBIO,
  type LoVisto,
  type RespuestaCancelacion,
} from '../domain/cancelacion.js';
import { Reloj } from '../domain/reloj.js';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { conAcciones, MSG_NO_ENCONTRADO, MSG_SIN_PERFIL } from './acciones-servicio.js';
import { CancelacionRepositorio } from './cancelacion.repositorio.js';
import { NotificadorCancelacion } from './notificador-cancelacion.js';

// HU29 — Cancela un servicio del cliente. NO exige la identidad verificada (basta el perfil de cliente): una persona
// siempre debe poder cancelar lo suyo. La REGLA (estados, umbral, conductor, tarifa), la cancelación atómica y el registro
// los hace la función de la base; aquí solo se traduce:
//  - lo cobrado = lo mostrado: si lo que el cliente vio ya no coincide (bandera o monto), no se cancela y se responde 409
//    con la cotización nueva;
//  - reintento seguro: un servicio ya cancelado devuelve 200 con lo guardado;
//  - el conductor se avisa solo si había uno y solo en la cancelación real; un fallo del aviso no deshace nada.
@Injectable()
export class CancelarServicioUseCase {
  private readonly logger = new Logger(CancelarServicioUseCase.name);

  constructor(
    private readonly servicios: ServiciosRepositorio,
    private readonly cancelacion: CancelacionRepositorio,
    private readonly notificador: NotificadorCancelacion,
    private readonly reloj: Reloj,
  ) {}

  async execute(userId: string, id: string, visto?: LoVisto | null): Promise<RespuestaCancelacion> {
    const cliente = await this.servicios.buscarClientePorUsuario(userId);
    if (!cliente) throw new ForbiddenException(MSG_SIN_PERFIL);

    const resultado = await this.cancelacion.cancelar(userId, id, visto ?? null);

    if (resultado.tipo === 'cambio_cotizacion') {
      throw new ConflictException({
        message: MSG_CANCELACION_CAMBIO,
        code: CODIGO_CANCELACION_CAMBIO,
        cotizacion: resultado.cotizacion,
      });
    }

    if (resultado.tipo === 'cancelado' && resultado.conductorId) {
      await this.avisarAlConductor(id, resultado.conductorId);
    }

    const detalle = await this.servicios.buscarDetalle(id, cliente.id);
    if (!detalle) throw new NotFoundException(MSG_NO_ENCONTRADO);
    return {
      ...conAcciones(detalle, this.reloj.ahora()),
      cancelacion: { aplicoCobro: resultado.aplicoCobro, monto: resultado.monto },
    };
  }

  // Un fallo del aviso se registra SIN el contenido del error (podría traer datos) y no se propaga.
  private async avisarAlConductor(servicioId: string, conductorId: string): Promise<void> {
    try {
      await this.notificador.servicioCancelado({ servicioId, conductorId });
    } catch {
      this.logger.warn(`No se pudo avisar al conductor de la cancelación del servicio ${servicioId}`);
    }
  }
}
