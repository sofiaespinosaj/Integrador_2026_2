import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

@Injectable()
export class EliminarTipoLavadoUseCase {
  constructor(private readonly repositorio: LavaderosRepositorio) {}

  async execute(
    token: string,
    lavaderoId: string,
    tipoId: string,
    usuarioActual: AuthUser,
  ): Promise<void> {
    const lavadero = await this.repositorio.obtenerPorId(lavaderoId, token);
    if (!lavadero) {
      throw new NotFoundException('El lavadero especificado no existe.');
    }

    const propietario = await this.repositorio.obtenerPropietario(lavaderoId, token);
    const esDuenio = Boolean(propietario && usuarioActual.id === propietario.usuarioId);
    const esAdmin = usuarioActual.role === 'admin';

    if (!esDuenio && !esAdmin) {
      throw new ForbiddenException('No tienes permisos para eliminar servicios de este lavadero.');
    }

    await this.repositorio.eliminarTipoLavado(token, lavaderoId, tipoId);
  }
}
