import { ConflictException, Injectable, Logger } from '@nestjs/common';
import type { DatosTarjetaPropiedad } from '../domain/tarjeta-propiedad.entity.js';
import { VehiculosRepositorio } from '../domain/vehiculos.gateway.js';

export interface ConfirmarVehiculoResult {
  id: string;
  mensaje: string;
}

/**
 * Caso de uso: persiste el vehículo en la BD después de que el usuario
 * confirma los datos extraídos por OCR (solo lectura; sin edición manual).
 *
 * Validaciones de negocio:
 *  - La placa no puede existir ya en el sistema (unicidad global).
 *  - Los datos se asocian al user_id del token (no del body).
 */
@Injectable()
export class ConfirmarVehiculoUseCase {
  private readonly logger = new Logger(ConfirmarVehiculoUseCase.name);

  constructor(private readonly repositorio: VehiculosRepositorio) {}

  async execute(
    userId: string,
    datos: DatosTarjetaPropiedad,
  ): Promise<ConfirmarVehiculoResult> {
    // Verificar unicidad de placa antes de intentar insertar
    if (datos.placa) {
      const existe = await this.repositorio.existePlaca(datos.placa);
      if (existe) {
        throw new ConflictException(
          `La placa ${datos.placa} ya se encuentra registrada en el sistema.`,
        );
      }
    }

    this.logger.log(
      `Registrando vehículo (placa=${datos.placa ?? 'sin placa'}) para el usuario ${userId}`,
    );
    const { id } = await this.repositorio.guardar(userId, datos);

    return {
      id,
      mensaje: 'Vehículo registrado exitosamente.',
    };
  }
}
