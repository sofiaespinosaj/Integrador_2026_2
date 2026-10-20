import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';
import { EvidenciasLavadoRepositorio, type EvidenciaLavadoGuardada } from '../domain/evidencias-lavado.repositorio.js';
import type { EstadoServicio } from '../domain/matriz-transiciones.js';
import {
  validarFisicoYUnicidadStorage,
  validarRutaSintacticaEvidencia,
} from './validar-evidencia.helper.js';

export interface SolicitudFinalizarLavado {
  servicioId: string;
  conductorUserId: string;
  archivoPath: string;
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
    // 1. Validación sintáctica previa (Anti-Path Traversal, esquema y pertenencia)
    validarRutaSintacticaEvidencia(solicitud.servicioId, solicitud.archivoPath, 'foto', 'la fotografía final');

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

    // 3. Idempotencia: si ya está en lavado_terminado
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

    // 4. Verificación física y unicidad en Storage (Ghost Object)
    await validarFisicoYUnicidadStorage(this.evidenciasRepo, solicitud.archivoPath, 'foto');

    // 5. Persistir evidencia final con compensación en Storage si falla DB
    let guardada: EvidenciaLavadoGuardada;
    try {
      guardada = await this.evidenciasRepo.guardarUna({
        servicioId: solicitud.servicioId,
        tipo: 'foto',
        archivoPath: solicitud.archivoPath,
        nota: solicitud.nota || 'Vehículo terminado - Listo para entrega',
        subidoPor: solicitud.conductorUserId,
        publicado: true,
      });
    } catch (error) {
      if (!(error instanceof ConflictException) && this.evidenciasRepo.eliminarObjetoStorage) {
        try {
          await this.evidenciasRepo.eliminarObjetoStorage(solicitud.archivoPath);
        } catch (errClean) {
          this.logger.error(`Error eliminando archivo físico ${solicitud.archivoPath}: ${errClean}`);
        }
      }
      throw error;
    }

    // 6. Transicionar estado: lavado_en_proceso -> lavado_terminado con compensación dual (DB + Storage)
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
      try {
        await this.evidenciasRepo.eliminarPorId(guardada.id);
      } catch (errDb) {
        this.logger.error(`Error eliminando evidencia en base de datos ${guardada.id}: ${errDb}`);
      }
      if (this.evidenciasRepo.eliminarObjetoStorage) {
        try {
          await this.evidenciasRepo.eliminarObjetoStorage(solicitud.archivoPath);
        } catch (errStorage) {
          this.logger.error(`Error eliminando foto final en storage ${solicitud.archivoPath}: ${errStorage}`);
        }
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
