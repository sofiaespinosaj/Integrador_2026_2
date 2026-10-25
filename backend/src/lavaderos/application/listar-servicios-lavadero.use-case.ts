import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { ServicioLavaderoOperativo } from '../domain/lavadero.entity.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

@Injectable()
export class ListarServiciosLavaderoUseCase {
  constructor(private readonly repositorio: LavaderosRepositorio) {}

  async execute(
    token: string,
    lavaderoId: string,
    usuarioActual: AuthUser,
    filtro: 'activos' | 'historial',
  ): Promise<ServicioLavaderoOperativo[]> {
    const lavadero = await this.repositorio.obtenerPorId(lavaderoId, token);
    if (!lavadero) {
      throw new NotFoundException('El lavadero indicado no existe.');
    }

    const propietario = await this.repositorio.obtenerPropietario(lavaderoId, token);
    const esDuenio = Boolean(propietario && usuarioActual.id === propietario.usuarioId);
    const esAdmin = usuarioActual.role === 'admin';

    if (!esDuenio && !esAdmin) {
      throw new ForbiddenException('No tienes permisos para consultar los servicios de este lavadero.');
    }

    return this.repositorio.listarServicios(token, lavaderoId, filtro);
  }
}
