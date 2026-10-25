import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { TipoLavadoEstablecimiento } from '../domain/lavadero.entity.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

@Injectable()
export class ListarTiposPorLavaderoUseCase {
  constructor(private readonly repositorio: LavaderosRepositorio) {}

  async execute(
    lavaderoId: string,
    token: string,
    usuarioActual?: AuthUser,
  ): Promise<TipoLavadoEstablecimiento[]> {
    const lavadero = await this.repositorio.obtenerPorId(lavaderoId, token);
    if (!lavadero) {
      throw new NotFoundException('El lavadero indicado no existe.');
    }

    const propietario = await this.repositorio.obtenerPropietario(lavaderoId, token);
    const esDuenio = Boolean(usuarioActual && propietario && usuarioActual.id === propietario.usuarioId);
    const esAdmin = usuarioActual?.role === 'admin';

    if (lavadero.estado !== 'activo' && !esDuenio && !esAdmin) {
      throw new BadRequestException('El lavadero no se encuentra activo.');
    }

    const soloActivos = !esDuenio && !esAdmin;
    return this.repositorio.listarTiposPorLavadero(lavaderoId, token, soloActivos);
  }
}

