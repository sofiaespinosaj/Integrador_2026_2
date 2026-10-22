import { ConflictException, Injectable } from '@nestjs/common';
import type { Lavadero } from '../domain/lavadero.entity.js';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { CrearLavaderoDto } from '../presentation/dto/crear-lavadero.dto.js';

@Injectable()
export class CrearLavaderoUseCase {
  constructor(private readonly lavaderosRepositorio: LavaderosRepositorio) {}

  async execute(token: string, userId: string, dto: CrearLavaderoDto): Promise<Lavadero> {
    const existente = await this.lavaderosRepositorio.obtenerPorUsuario(token, userId);
    if (existente) {
      throw new ConflictException('El usuario ya tiene un lavadero registrado.');
    }

    return this.lavaderosRepositorio.crear(token, {
      nombre: dto.nombre.trim(),
      nit: dto.nit.trim(),
      telefono: dto.telefono.trim(),
      horarios: dto.horarios.trim(),
      direccion: dto.direccion.trim(),
      latitud: dto.latitud,
      longitud: dto.longitud,
      fotoUrl: dto.fotoUrl ?? null,
      estado: 'inactivo',
      visibleEnCatalogo: false,
      usuarioId: userId,
    });
  }
}
