import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { Lavadero } from '../domain/lavadero.entity.js';
import type { ActualizarLavaderoDto } from '../presentation/dto/actualizar-lavadero.dto.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

@Injectable()
export class ActualizarLavaderoUseCase {
  constructor(private readonly repositorio: LavaderosRepositorio) {}

  async execute(
    token: string,
    lavaderoId: string,
    usuarioActual: AuthUser,
    dto: ActualizarLavaderoDto,
  ): Promise<Lavadero> {
    const lavadero = await this.repositorio.obtenerPorId(lavaderoId, token);
    if (!lavadero) {
      throw new NotFoundException('El lavadero especificado no existe.');
    }

    const propietario = await this.repositorio.obtenerPropietario(lavaderoId, token);
    const esDuenio = Boolean(propietario && usuarioActual.id === propietario.usuarioId);
    const esAdmin = usuarioActual.role === 'admin';

    if (!esDuenio && !esAdmin) {
      throw new ForbiddenException('No tienes permisos para modificar este establecimiento.');
    }

    return this.repositorio.actualizar(token, lavaderoId, {
      nombre: dto.nombre,
      nit: dto.nit,
      telefono: dto.telefono,
      horarios: dto.horarios,
      direccion: dto.direccion,
      latitud: dto.latitud,
      longitud: dto.longitud,
      fotoUrl: dto.fotoUrl,
      estado: dto.estado,
      visibleEnCatalogo: dto.visibleEnCatalogo,
    });
  }
}
