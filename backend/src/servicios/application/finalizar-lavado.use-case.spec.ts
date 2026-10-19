import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FinalizarLavadoUseCase } from './finalizar-lavado.use-case.js';
import type { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';
import type { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';

describe('FinalizarLavadoUseCase', () => {
  let useCase: FinalizarLavadoUseCase;
  let cambiarEstado: Partial<Record<keyof CambiarEstadoServicioUseCase, ReturnType<typeof vi.fn>>>;
  let evidenciasRepo: Partial<Record<keyof EvidenciasLavadoRepositorio, ReturnType<typeof vi.fn>>>;

  const SOLICITUD = {
    servicioId: '11111111-1111-4111-8111-111111111111',
    conductorUserId: '22222222-2222-4222-8222-222222222222',
    archivoUrl: 'https://storage.supabase.co/bucket/vehiculo-final.jpg',
    nota: 'Vehículo impecable listo para entrega',
  };

  beforeEach(() => {
    cambiarEstado = {
      execute: vi.fn(),
    };
    evidenciasRepo = {
      verificarConductorAsignado: vi.fn(),
      guardarUna: vi.fn(),
    };
    useCase = new FinalizarLavadoUseCase(
      cambiarEstado as unknown as CambiarEstadoServicioUseCase,
      evidenciasRepo as unknown as EvidenciasLavadoRepositorio,
    );
  });

  it('lanza 404 si el servicio no existe', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: false,
      conductorId: null,
      estado: null,
    });

    await expect(useCase.execute(SOLICITUD)).rejects.toThrow(NotFoundException);
  });

  it('lanza 403 (Anti-IDOR) si el conductor no está asignado al servicio', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: false,
      conductorId: 'otro-conductor-id',
      estado: 'lavado_en_proceso',
    });

    await expect(useCase.execute(SOLICITUD)).rejects.toThrow(ForbiddenException);
    await expect(useCase.execute(SOLICITUD)).rejects.toThrow('No tienes autorización para gestionar este servicio');
  });

  it('devuelve idempotente si el servicio ya se encuentra en lavado_terminado', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_terminado',
    });

    const res = await useCase.execute(SOLICITUD);

    expect(res).toEqual({
      resultado: 'idempotente',
      estado: 'lavado_terminado',
    });
    expect(cambiarEstado.execute).not.toHaveBeenCalled();
    expect(evidenciasRepo.guardarUna).not.toHaveBeenCalled();
  });

  it('lanza 409 si el servicio no se encuentra en lavado_en_proceso', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'en_lavadero',
    });

    await expect(useCase.execute(SOLICITUD)).rejects.toThrow(ConflictException);
    await expect(useCase.execute(SOLICITUD)).rejects.toThrow('No se puede finalizar el lavado porque el servicio no está en proceso de lavado');
  });

  it('lanza 400 si la URL de la evidencia final no es una fotografía válida', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });

    await expect(
      useCase.execute({
        ...SOLICITUD,
        archivoUrl: 'https://storage.supabase.co/bucket/video.mp4',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('guarda evidencia fotográfica final y transiciona exitosamente a lavado_terminado', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });

    cambiarEstado.execute!.mockResolvedValue({
      resultado: 'cambiado',
      estado: 'lavado_terminado',
    });

    const res = await useCase.execute(SOLICITUD);

    expect(evidenciasRepo.guardarUna).toHaveBeenCalledWith({
      servicioId: SOLICITUD.servicioId,
      tipo: 'foto',
      archivoUrl: SOLICITUD.archivoUrl,
      nota: SOLICITUD.nota,
      subidoPor: SOLICITUD.conductorUserId,
      publicado: true,
    });

    expect(cambiarEstado.execute).toHaveBeenCalledWith({
      servicioId: SOLICITUD.servicioId,
      estadoEsperado: 'lavado_en_proceso',
      estadoDestino: 'lavado_terminado',
      rol: 'conductor',
      actorId: SOLICITUD.conductorUserId,
    });

    expect(res).toEqual({
      resultado: 'cambiado',
      estado: 'lavado_terminado',
    });
  });

  it('ejecuta compensación eliminando la evidencia guardada si la transición de estado falla', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });
    evidenciasRepo.guardarUna!.mockResolvedValue({
      id: 'evidencia-id-123',
      servicioId: SOLICITUD.servicioId,
      tipo: 'foto',
      archivoUrl: SOLICITUD.archivoUrl,
      nota: SOLICITUD.nota,
      subidoPor: SOLICITUD.conductorUserId,
      publicado: true,
    });
    evidenciasRepo.eliminarPorId = vi.fn().mockResolvedValue(undefined);

    cambiarEstado.execute!.mockRejectedValue(new ConflictException('Estado modificado concurrentemente'));

    await expect(useCase.execute(SOLICITUD)).rejects.toThrow(ConflictException);

    expect(evidenciasRepo.guardarUna).toHaveBeenCalled();
    expect(evidenciasRepo.eliminarPorId).toHaveBeenCalledWith('evidencia-id-123');
  });

  it('rechaza si el archivoPath contiene secuencias de path traversal o pertenece a otro servicio', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });

    await expect(
      useCase.execute({
        ...SOLICITUD,
        archivoUrl: 'servicios/srv-otro/final.jpg',
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
