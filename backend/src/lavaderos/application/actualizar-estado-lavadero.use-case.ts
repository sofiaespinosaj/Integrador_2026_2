import { BadRequestException, Injectable } from '@nestjs/common';
import type { EstadoLavadero, Lavadero } from '../domain/lavadero.entity.js';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import { DatosBancariosService } from '../../datos-bancarios/application/datos-bancarios.service.js';

@Injectable()
export class ActualizarEstadoLavaderoUseCase {
  constructor(
    private readonly lavaderosRepositorio: LavaderosRepositorio,
    private readonly datosBancariosService: DatosBancariosService,
  ) {}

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

      const propietario = await this.lavaderosRepositorio.obtenerPropietario(id, token);
      if (!propietario || !propietario.usuarioId) {
        throw new BadRequestException('El lavadero no existe o no tiene un usuario propietario válido.');
      }
      const tieneBancarios = await this.datosBancariosService.validarTieneDatosRegistrados(propietario.usuarioId);
      if (!tieneBancarios) {
        throw new BadRequestException(
          'No puedes activar el lavadero ni hacerlo visible en el catálogo: tus datos bancarios y certificación deben estar aprobados por el administrador.',
        );
      }
    }

    return this.lavaderosRepositorio.actualizarEstado(token, id, estado, visibleEnCatalogo);
  }
}
