import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';
import { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';
import type { EvidenciaItemDto } from '../presentation/dto/iniciar-lavado.dto.js';
import type { EstadoServicio } from '../domain/matriz-transiciones.js';

export interface SolicitudIniciarLavado {
  servicioId: string;
  conductorUserId: string;
  evidencias: EvidenciaItemDto[];
}

export interface ResultadoIniciarLavado {
  resultado: 'cambiado' | 'idempotente';
  estado: EstadoServicio;
  evidenciasRegistradas: number;
}

export const MAX_FOTOS_LAVADO = 8;

@Injectable()
export class IniciarLavadoUseCase {
  private readonly logger = new Logger(IniciarLavadoUseCase.name);

  constructor(
    private readonly cambiarEstado: CambiarEstadoServicioUseCase,
    private readonly evidenciasRepo: EvidenciasLavadoRepositorio,
  ) {}

  async execute(solicitud: SolicitudIniciarLavado): Promise<ResultadoIniciarLavado> {
    if (!solicitud.evidencias || solicitud.evidencias.length === 0) {
      throw new BadRequestException('Debes adjuntar al menos una fotografía de evidencia');
    }

    if (solicitud.evidencias.length > MAX_FOTOS_LAVADO) {
      throw new BadRequestException(`No se pueden registrar más de ${MAX_FOTOS_LAVADO} evidencias iniciales`);
    }

    // Validación de seguridad Anti-Path Traversal y pertenencia al servicio
    for (const ev of solicitud.evidencias) {
      const ruta = ev.archivoPath || ev.archivoUrl;
      if (!ruta) {
        throw new BadRequestException('La evidencia es obligatoria');
      }
      if (ev.archivoPath) {
        if (!ev.archivoPath.startsWith(`servicios/${solicitud.servicioId}/`)) {
          throw new BadRequestException('La ruta de la evidencia no pertenece al servicio indicado');
        }
        if (ev.archivoPath.includes('..') || ev.archivoPath.includes('//')) {
          throw new BadRequestException('La ruta de la evidencia contiene secuencias de navegación no permitidas');
        }
      }
    }

    // 1. Transicionar estado: en_lavadero -> lavado_en_proceso
    // Si el servicio no está en 'en_lavadero' o el conductor no es el asignado, lanzará la excepción correspondiente.
    const transicion = await this.cambiarEstado.execute({
      servicioId: solicitud.servicioId,
      estadoEsperado: 'en_lavadero',
      estadoDestino: 'lavado_en_proceso',
      rol: 'conductor',
      actorId: solicitud.conductorUserId,
    });

    // 2. Persistir las evidencias de lavado con compensación atómica
    let evidenciasGuardadas;
    try {
      evidenciasGuardadas = await this.evidenciasRepo.guardarVarias(
        solicitud.evidencias.map((e) => {
          const ruta = e.archivoPath || e.archivoUrl || '';
          return {
            servicioId: solicitud.servicioId,
            tipo: e.tipo ?? 'foto',
            archivoUrl: ruta,
            nota: e.nota ?? null,
            subidoPor: solicitud.conductorUserId,
            publicado: true,
          };
        }),
      );
    } catch (error) {
      // Compensación: revertir la transición para evitar servicios en lavado_en_proceso sin evidencias
      if (transicion.resultado === 'cambiado') {
        try {
          await this.cambiarEstado.execute({
            servicioId: solicitud.servicioId,
            estadoEsperado: 'lavado_en_proceso',
            estadoDestino: 'en_lavadero',
            rol: 'admin',
            actorId: 'compensacion-sistema',
          });
        } catch (errCompensar) {
          this.logger.error(`Error revirtiendo estado de servicio ${solicitud.servicioId}: ${errCompensar}`);
        }
      }
      throw error;
    }

    this.logger.log(
      `Conductor ${solicitud.conductorUserId} inició lavado del servicio ${solicitud.servicioId} con ${evidenciasGuardadas.length} evidencias`,
    );

    return {
      resultado: transicion.resultado,
      estado: transicion.estado,
      evidenciasRegistradas: evidenciasGuardadas.length,
    };
  }
}
