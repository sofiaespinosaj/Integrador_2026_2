import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EvidenciasLavadoRepositorio, type EvidenciaLavadoGuardada } from '../domain/evidencias-lavado.repositorio.js';

export interface SolicitudEvidenciaAdicional {
  servicioId: string;
  conductorUserId: string;
  tipo: 'foto' | 'video';
  archivoUrl: string;
  nota?: string | null;
}

export interface ResultadoEvidenciaAdicional {
  resultado: 'registrado';
  evidencia: EvidenciaLavadoGuardada;
}

export const MAX_FOTOS_LAVADO = 8;

@Injectable()
export class RegistrarEvidenciaAdicionalUseCase {
  private readonly logger = new Logger(RegistrarEvidenciaAdicionalUseCase.name);

  constructor(private readonly evidenciasRepo: EvidenciasLavadoRepositorio) {}

  async execute(solicitud: SolicitudEvidenciaAdicional): Promise<ResultadoEvidenciaAdicional> {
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

    // 2. Verificación de estado operativo
    if (verificacion.estado !== 'lavado_en_proceso') {
      throw new ConflictException(
        `Solo se pueden registrar evidencias continuas cuando el servicio está en proceso de lavado. Estado actual: ${verificacion.estado}`,
      );
    }

    // 3. Reglas de archivo, Anti-Path Traversal y límites por tipo
    const ruta = solicitud.archivoUrl;
    if (!ruta) {
      throw new BadRequestException('La evidencia es obligatoria');
    }

    if (ruta.startsWith('servicios/')) {
      if (!ruta.startsWith(`servicios/${solicitud.servicioId}/`)) {
        throw new BadRequestException('La ruta de la evidencia no pertenece al servicio indicado');
      }
      if (ruta.includes('..') || ruta.includes('//')) {
        throw new BadRequestException('La ruta de la evidencia contiene secuencias de navegación no permitidas');
      }
    }

    const urlLimpia = ruta.split('?')[0].toLowerCase();

    if (solicitud.tipo === 'foto') {
      if (!urlLimpia.match(/\.(jpg|jpeg|png|webp)$/i)) {
        throw new BadRequestException('El archivo proporcionado no corresponde a una fotografía válida (JPG, PNG, WEBP)');
      }

      const conteo = await this.evidenciasRepo.contarPorTipo(solicitud.servicioId);
      if (conteo.fotos >= MAX_FOTOS_LAVADO) {
        throw new BadRequestException(
          `Límite alcanzado: se permite un máximo de ${MAX_FOTOS_LAVADO} fotos por servicio`,
        );
      }
    } else if (solicitud.tipo === 'video') {
      if (!urlLimpia.match(/\.(mp4|mov)$/i)) {
        throw new BadRequestException('El archivo proporcionado no corresponde a un video válido (MP4, MOV)');
      }
    }

    // 4. Inserción de evidencia
    const guardada = await this.evidenciasRepo.guardarUna({
      servicioId: solicitud.servicioId,
      tipo: solicitud.tipo,
      archivoUrl: solicitud.archivoUrl,
      nota: solicitud.nota ?? null,
      subidoPor: solicitud.conductorUserId,
      publicado: true,
    });

    this.logger.log(
      `Conductor ${solicitud.conductorUserId} registró evidencia adicional (${solicitud.tipo}) en servicio ${solicitud.servicioId}`,
    );

    return {
      resultado: 'registrado',
      evidencia: guardada,
    };
  }
}
