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

    // 1. Transicionar estado: en_lavadero -> lavado_en_proceso
    // Si el servicio no está en 'en_lavadero' o el conductor no es el asignado, lanzará la excepción correspondiente.
    const transicion = await this.cambiarEstado.execute({
      servicioId: solicitud.servicioId,
      estadoEsperado: 'en_lavadero',
      estadoDestino: 'lavado_en_proceso',
      rol: 'conductor',
      actorId: solicitud.conductorUserId,
    });

    // 2. Persistir las evidencias de lavado
    const evidenciasGuardadas = await this.evidenciasRepo.guardarVarias(
      solicitud.evidencias.map((e) => ({
        servicioId: solicitud.servicioId,
        tipo: e.tipo ?? 'foto',
        archivoUrl: (e.archivoPath || e.archivoUrl)!,
        nota: e.nota ?? null,
        subidoPor: solicitud.conductorUserId,
        publicado: true,
      })),
    );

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
