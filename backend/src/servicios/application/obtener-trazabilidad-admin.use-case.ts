import { Injectable, NotFoundException } from '@nestjs/common';
import { Reloj } from '../domain/reloj.js';
import { aTrazabilidadAdmin, type TrazabilidadAdmin } from '../domain/trazabilidad.js';
import { MSG_NO_ENCONTRADO } from './acciones-servicio.js';
import { TrazabilidadRepositorio } from './trazabilidad.repositorio.js';

// HU09 (RF-20) — Trazabilidad de cualquier servicio para el administrador: quién cambió cada estado y por qué. El rol
// «admin» lo exige el controlador (`@Roles('admin')`); aquí solo se resuelve el servicio. Inexistente → 404.
@Injectable()
export class ObtenerTrazabilidadAdminUseCase {
  constructor(
    private readonly trazabilidad: TrazabilidadRepositorio,
    private readonly reloj: Reloj,
  ) {}

  async execute(servicioId: string): Promise<TrazabilidadAdmin> {
    const traza = await this.trazabilidad.leerParaAdmin(servicioId);
    if (!traza) throw new NotFoundException(MSG_NO_ENCONTRADO);
    return aTrazabilidadAdmin(servicioId, traza, this.reloj.ahora());
  }
}
