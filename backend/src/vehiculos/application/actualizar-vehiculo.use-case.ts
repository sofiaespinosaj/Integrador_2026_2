import { Injectable, Logger } from '@nestjs/common';
import type { DatosTarjetaPropiedad } from '../domain/tarjeta-propiedad.entity.js';
import { VehiculosRepositorio } from '../domain/vehiculos.gateway.js';
import { validarCamposCompletosTarjeta } from './confirmar-vehiculo.use-case.js';

export interface ActualizarVehiculoResult {
  id: string;
  mensaje: string;
}

/**
 * Caso de uso: actualiza los datos técnicos de un vehículo registrado
 * a partir de un re-escaneo de su tarjeta de propiedad.
 * Valida que todos los campos hayan sido detectados, que el vehículo pertenezca
 * al usuario autenticado y que la placa escaneada corresponda al mismo vehículo.
 */
@Injectable()
export class ActualizarVehiculoUseCase {
  private readonly logger = new Logger(ActualizarVehiculoUseCase.name);

  constructor(private readonly repositorio: VehiculosRepositorio) {}

  async execute(
    vehiculoId: string,
    userId: string,
    datos: DatosTarjetaPropiedad,
  ): Promise<ActualizarVehiculoResult> {
    // 1. Validar que no existan campos no detectados al re-escanear
    validarCamposCompletosTarjeta(datos);

    this.logger.log(
      `Actualizando vehículo ${vehiculoId} para el usuario ${userId}`,
    );

    const { id } = await this.repositorio.actualizar(vehiculoId, userId, datos);

    return {
      id,
      mensaje: 'Información del vehículo actualizada exitosamente.',
    };
  }
}
