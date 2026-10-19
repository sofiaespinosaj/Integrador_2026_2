import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';
import { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';
import type { EstadoServicio } from '../domain/matriz-transiciones.js';

export interface SolicitudFinalizarLavado {
  servicioId: string;
  conductorUserId: string;
  archivoUrl: string;
  nota?: string | null;
}

export interface ResultadoFinalizarLavado {
  resultado: 'cambiado' | 'idempotente';
  estado: EstadoServicio;
}

@Injectable()
export class FinalizarLavadoUseCase {
  private readonly logger = new Logger(FinalizarLavadoUseCase.name);

  constructor(
    private readonly cambiarEstado: CambiarEstadoServicioUseCase,
    private readonly evidenciasRepo: EvidenciasLavadoRepositorio,
  ) {}

  async execute(solicitud: SolicitudFinalizarLavado): Promise<ResultadoFinalizarLavado> {
    // 1. Verificación IDOR y existencia de servicio
    const verificacion = await this.evidenciasRepo.verificarConductorAsignado(
      solicitud.servicioId,
      solicitud.conductorUserId,
    );

    if (verificacion.estado === null) {
      throw new NotFoundException('Servicio no encontrado');
    }

    if (!verificacion.asignado) {
      throw new ForbiddenException('No tienes autorización para gestionar este servicio');
    }

    // Idempotencia: si ya está en lavado_terminado
    if (verificacion.estado === 'lavado_terminado') {
      return {
        resultado: 'idempotente',
        estado: 'lavado_terminado',
      };
    }

    if (verificacion.estado !== 'lavado_en_proceso') {
      throw new ConflictException(
        `No se puede finalizar el lavado porque el servicio no está en proceso de lavado. Estado actual: ${verificacion.estado}`,
      );
    }

    // 2. Validación de archivo de foto final y Anti-Path Traversal
    const ruta = solicitud.archivoUrl;
    if (!ruta) {
      throw new BadRequestException('La fotografía final de entrega es obligatoria');
    }

    if (ruta.startsWith('servicios/')) {
      if (!ruta.startsWith(`servicios/${solicitud.servicioId}/`)) {
        throw new BadRequestException('La ruta de la fotografía final no pertenece al servicio indicado');
      }
      if (ruta.includes('..') || ruta.includes('//')) {
        throw new BadRequestException('La ruta de la fotografía contiene secuencias de navegación no permitidas');
      }
    }

    const urlLimpia = ruta.split('?')[0].toLowerCase();
    if (!urlLimpia.match(/\.(jpg|jpeg|png|webp)$/i)) {
      throw new BadRequestException('La evidencia final debe ser una fotografía válida (JPG, PNG, WEBP)');
    }

    // 3. Persistir evidencia final del vehículo terminado con compensación atómica
    const guardada = await this.evidenciasRepo.guardarUna({
      servicioId: solicitud.servicioId,
      tipo: 'foto',
      archivoUrl: solicitud.archivoUrl,
      nota: solicitud.nota || 'Vehículo terminado - Listo para entrega',
      subidoPor: solicitud.conductorUserId,
      publicado: true,
    });

    // 4. Transicionar estado: lavado_en_proceso -> lavado_terminado
    let transicion;
    try {
      transicion = await this.cambiarEstado.execute({
        servicioId: solicitud.servicioId,
        estadoEsperado: 'lavado_en_proceso',
        estadoDestino: 'lavado_terminado',
        rol: 'conductor',
        actorId: solicitud.conductorUserId,
      });
    } catch (error) {
      // Compensación: eliminar la foto final persistida para evitar huérfanos si la transición fue rechazada
      try {
        await this.evidenciasRepo.eliminarPorId(guardada.id);
      } catch (errCompensar) {
        this.logger.error(`Error eliminando foto huérfana de servicio ${solicitud.servicioId}: ${errCompensar}`);
      }
      throw error;
    }

    this.logger.log(
      `Conductor ${solicitud.conductorUserId} finalizó lavado del servicio ${solicitud.servicioId} (resultado: ${transicion.resultado})`,
    );

    return {
      resultado: transicion.resultado,
      estado: transicion.estado,
    };
  }
}
