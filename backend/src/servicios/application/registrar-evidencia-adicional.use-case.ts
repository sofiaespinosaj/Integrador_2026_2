import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EvidenciasLavadoRepositorio, type EvidenciaLavadoGuardada } from '../domain/evidencias-lavado.repositorio.js';
import {
  MAX_FOTOS_LAVADO,
  validarFisicoYUnicidadStorage,
  validarRutaSintacticaEvidencia,
} from './validar-evidencia.helper.js';

export interface SolicitudEvidenciaAdicional {
  servicioId: string;
  conductorUserId: string;
  tipo: 'foto' | 'video';
  archivoPath: string;
  nota?: string | null;
}

export interface ResultadoEvidenciaAdicional {
  resultado: 'registrado';
  evidencia: EvidenciaLavadoGuardada;
}

export { MAX_FOTOS_LAVADO };

@Injectable()
export class RegistrarEvidenciaAdicionalUseCase {
  private readonly logger = new Logger(RegistrarEvidenciaAdicionalUseCase.name);

  constructor(private readonly evidenciasRepo: EvidenciasLavadoRepositorio) {}

  async execute(solicitud: SolicitudEvidenciaAdicional): Promise<ResultadoEvidenciaAdicional> {
    // 1. Validación sintáctica previa (Anti-Path Traversal, esquema y pertenencia)
    validarRutaSintacticaEvidencia(solicitud.servicioId, solicitud.archivoPath, solicitud.tipo);

    // 2. Verificación IDOR y existencia de servicio
    const verificacion = await this.evidenciasRepo.verificarConductorAsignado(
      solicitud.servicioId,
      solicitud.conductorUserId,
    );

    if (verificacion.conductorId === null && verificacion.estado === null) {
      throw new NotFoundException('Servicio no encontrado');
    }

    if (!verificacion.asignado) {
      throw new ForbiddenException('No tienes autorización para gestionar este servicio');
    }

    // 3. Verificación de estado operativo
    if (verificacion.estado !== 'lavado_en_proceso') {
      throw new ConflictException(
        `Solo se pueden registrar evidencias continuas cuando el servicio está en proceso de lavado. Estado actual: ${verificacion.estado}`,
      );
    }

    // 4. Límites de fotos
    if (solicitud.tipo === 'foto') {
      const conteo = await this.evidenciasRepo.contarPorTipo(solicitud.servicioId);
      if (conteo.fotos >= MAX_FOTOS_LAVADO) {
        throw new BadRequestException(
          `Límite alcanzado: se permite un máximo de ${MAX_FOTOS_LAVADO} fotos por servicio`,
        );
      }
    }

    // 5. Verificación física y unicidad en Storage (Ghost Object)
    await validarFisicoYUnicidadStorage(this.evidenciasRepo, solicitud.archivoPath, solicitud.tipo);

    // 6. Inserción de evidencia con compensación en Storage si falla DB
    let guardada: EvidenciaLavadoGuardada;
    try {
      guardada = await this.evidenciasRepo.guardarUna({
        servicioId: solicitud.servicioId,
        tipo: solicitud.tipo,
        archivoPath: solicitud.archivoPath,
        nota: solicitud.nota ?? null,
        subidoPor: solicitud.conductorUserId,
        publicado: true,
      });
    } catch (error) {
      if (!(error instanceof ConflictException) && this.evidenciasRepo.eliminarObjetoStorage) {
        try {
          await this.evidenciasRepo.eliminarObjetoStorage(solicitud.archivoPath);
        } catch (errClean) {
          this.logger.error(`Error compensando archivo físico ${solicitud.archivoPath}: ${errClean}`);
        }
      }
      throw error;
    }

    this.logger.log(
      `Conductor ${solicitud.conductorUserId} registró evidencia adicional (${solicitud.tipo}) en servicio ${solicitud.servicioId}`,
    );

    return {
      resultado: 'registrado',
      evidencia: guardada,
    };
  }
}
