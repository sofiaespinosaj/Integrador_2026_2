import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { LavaderosRepositorio } from '../domain/lavaderos.gateway.js';
import type { Lavadero } from '../domain/lavadero.entity.js';

/**
 * Calcula la distancia en kilómetros entre dos coordenadas usando la fórmula de Haversine.
 */
function calcularDistanciaHaversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Radio de la Tierra en km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

@Injectable()
export class AsignarLavaderoUseCase {
  constructor(private readonly repositorio: LavaderosRepositorio) {}

  async execute(token: string, lavaderoId?: string, latitud?: number, longitud?: number): Promise<Lavadero> {
    if (lavaderoId) {
      // Selección manual
      const lavadero = await this.repositorio.obtenerPorId(lavaderoId, token);
      if (!lavadero) {
        throw new NotFoundException('El lavadero seleccionado no fue encontrado.');
      }
      if (lavadero.estado !== 'activo') {
        throw new BadRequestException('El lavadero seleccionado no se encuentra activo actualmente.');
      }
      return lavadero;
    }

    if (latitud !== undefined && longitud !== undefined) {
      // Asignación Automática guiada por cercanía
      const lavaderosActivos = await this.repositorio.listarActivos(token);
      
      const lavaderosValidos = lavaderosActivos.filter(
        (l) => l.latitud !== null && l.longitud !== null
      );

      if (lavaderosValidos.length === 0) {
        throw new NotFoundException('No hay lavaderos disponibles cercanos en este momento.');
      }

      let lavaderoCercano: Lavadero | null = null;
      let distanciaMinima = Infinity;

      for (const lavadero of lavaderosValidos) {
        const distancia = calcularDistanciaHaversine(
          latitud,
          longitud,
          lavadero.latitud as number,
          lavadero.longitud as number
        );

        if (distancia < distanciaMinima) {
          distanciaMinima = distancia;
          lavaderoCercano = lavadero;
        }
      }

      if (!lavaderoCercano) {
        throw new NotFoundException('No se pudo determinar un lavadero cercano válido.');
      }

      return lavaderoCercano;
    }

    throw new BadRequestException('Debe proporcionar un ID de lavadero o coordenadas geográficas.');
  }
}
