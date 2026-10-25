import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { TipoLavadoEstablecimiento } from '../domain/lavadero.entity.js';
import type { ActualizarTipoLavadoDto } from '../presentation/dto/actualizar-tipo-lavado.dto.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

@Injectable()
export class ActualizarTipoLavadoUseCase {
  constructor(private readonly repositorio: LavaderosRepositorio) {}

  async execute(
    token: string,
    lavaderoId: string,
    tipoId: string,
    usuarioActual: AuthUser,
    dto: ActualizarTipoLavadoDto,
  ): Promise<TipoLavadoEstablecimiento> {
    const lavadero = await this.repositorio.obtenerPorId(lavaderoId, token);
    if (!lavadero) {
      throw new NotFoundException('El lavadero especificado no existe.');
    }

    const propietario = await this.repositorio.obtenerPropietario(lavaderoId, token);
    const esDuenio = Boolean(propietario && usuarioActual.id === propietario.usuarioId);
    const esAdmin = usuarioActual.role === 'admin';

    if (!esDuenio && !esAdmin) {
      throw new ForbiddenException('No tienes permisos para modificar servicios en este lavadero.');
    }

    return this.repositorio.actualizarTipoLavado(token, lavaderoId, tipoId, {
      nombre: dto.nombre,
      descripcion: dto.descripcion,
      precioBase: dto.precioBase,
      duracionMinutos: dto.duracionMinutos,
      activo: dto.activo,
    });
  }
}
