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
import type { EvidenciaItemDto } from '../presentation/dto/iniciar-lavado.dto.js';
import type { EstadoServicio } from '../domain/matriz-transiciones.js';
import {
  MAX_FOTOS_LAVADO,
  validarFisicoYUnicidadStorage,
  validarRutaSintacticaEvidencia,
} from './validar-evidencia.helper.js';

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

export { MAX_FOTOS_LAVADO };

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

    // 1. Validación de seguridad Anti-Path Traversal, esquema y pertenencia al servicio
    for (const ev of solicitud.evidencias) {
      validarRutaSintacticaEvidencia(solicitud.servicioId, ev.archivoPath, ev.tipo ?? 'foto');
    }

    // 2. Verificación temprana de conductor asignado y estado operativo (Anti-IDOR y anti-regresión)
    if (this.evidenciasRepo.verificarConductorAsignado) {
      const verificacion = await this.evidenciasRepo.verificarConductorAsignado(
        solicitud.servicioId,
        solicitud.conductorUserId,
      );

      if (verificacion.conductorId === null && verificacion.estado === null) {
        throw new NotFoundException('Servicio o conductor no encontrado');
      }

      if (!verificacion.asignado) {
        throw new ForbiddenException('No tienes autorización para gestionar este servicio');
      }

      if (verificacion.estado === 'lavado_en_proceso') {
        return {
          resultado: 'idempotente',
          estado: 'lavado_en_proceso',
          evidenciasRegistradas: 0,
        };
      }

      if (verificacion.estado !== 'en_lavadero') {
        throw new ConflictException(
          `El servicio no está en estado en_lavadero. Estado actual: ${verificacion.estado}`,
        );
      }
    }

    // 3. Verificación de unicidad y objeto físico en Storage (Ghost Object)
    for (const ev of solicitud.evidencias) {
      await validarFisicoYUnicidadStorage(this.evidenciasRepo, ev.archivoPath, ev.tipo ?? 'foto');
    }

    // 4. Persistir las evidencias de lavado con compensación en storage si falla DB
    let evidenciasGuardadas;
    try {
      evidenciasGuardadas = await this.evidenciasRepo.guardarVarias(
        solicitud.evidencias.map((e) => ({
          servicioId: solicitud.servicioId,
          tipo: e.tipo ?? 'foto',
          archivoPath: e.archivoPath,
          nota: e.nota ?? null,
          subidoPor: solicitud.conductorUserId,
          publicado: true,
        })),
      );
    } catch (error) {
      if (!(error instanceof ConflictException) && this.evidenciasRepo.eliminarObjetoStorage) {
        await Promise.allSettled(
          solicitud.evidencias.map((e) => this.evidenciasRepo.eliminarObjetoStorage(e.archivoPath)),
        );
      }
      throw error;
    }

    // 5. Transicionar estado: en_lavadero -> lavado_en_proceso
    // Si la transición falla, compensación atómica dual: DB + Storage
    let transicion;
    try {
      transicion = await this.cambiarEstado.execute({
        servicioId: solicitud.servicioId,
        estadoEsperado: 'en_lavadero',
        estadoDestino: 'lavado_en_proceso',
        rol: 'conductor',
        actorId: solicitud.conductorUserId,
      });
    } catch (error) {
      await Promise.allSettled(evidenciasGuardadas.map((ev) => this.evidenciasRepo.eliminarPorId(ev.id)));
      if (this.evidenciasRepo.eliminarObjetoStorage) {
        await Promise.allSettled(
          solicitud.evidencias.map((e) => this.evidenciasRepo.eliminarObjetoStorage(e.archivoPath)),
        );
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
