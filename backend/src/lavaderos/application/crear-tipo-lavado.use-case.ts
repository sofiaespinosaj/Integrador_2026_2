import { Injectable } from '@nestjs/common';
import type { TipoLavadoEstablecimiento } from '../domain/lavadero.entity.js';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { CrearTipoLavadoDto } from '../presentation/dto/crear-tipo-lavado.dto.js';

@Injectable()
export class CrearTipoLavadoUseCase {
  constructor(private readonly lavaderosRepositorio: LavaderosRepositorio) {}

  async execute(
    token: string,
    lavaderoId: string,
    dto: CrearTipoLavadoDto,
  ): Promise<TipoLavadoEstablecimiento> {
    return this.lavaderosRepositorio.crearTipoLavado(token, {
      nombre: dto.nombre.trim(),
      descripcion: dto.descripcion.trim(),
      precioBase: dto.precioBase,
      duracionMinutos: dto.duracionMinutos,
      lavaderoId,
      activo: dto.activo ?? true,
    });
  }
}
