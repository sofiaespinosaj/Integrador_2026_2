import { BadRequestException, Injectable } from '@nestjs/common';
import type { EstadoLavadero, Lavadero } from '../domain/lavadero.entity.js';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';

@Injectable()
export class ActualizarEstadoLavaderoUseCase {
  constructor(private readonly lavaderosRepositorio: LavaderosRepositorio) {}

  async execute(
    token: string,
    id: string,
    estado: EstadoLavadero,
    visibleEnCatalogo: boolean,
  ): Promise<Lavadero> {
    if (estado === 'activo' || visibleEnCatalogo) {
      const tipos = await this.lavaderosRepositorio.listarTiposPorLavadero(id, token);
      const activos = (tipos || []).filter((t) => t.activo !== false);
      if (activos.length === 0) {
        throw new BadRequestException(
          'No se puede activar el lavadero en el catálogo sin al menos un tipo de lavado configurado.',
        );
      }
    }

    return this.lavaderosRepositorio.actualizarEstado(token, id, estado, visibleEnCatalogo);
  }
}
