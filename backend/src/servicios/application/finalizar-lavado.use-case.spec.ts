import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FinalizarLavadoUseCase } from './finalizar-lavado.use-case.js';
import type { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';
import type { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';

describe('FinalizarLavadoUseCase', () => {
  let useCase: FinalizarLavadoUseCase;
  let cambiarEstado: Partial<Record<keyof CambiarEstadoServicioUseCase, ReturnType<typeof vi.fn>>>;
  let evidenciasRepo: Partial<Record<keyof EvidenciasLavadoRepositorio, ReturnType<typeof vi.fn>>>;

  const SERVICIO_ID = '11111111-1111-4111-8111-111111111111';
  const CONDUCTOR_USER_ID = '22222222-2222-4222-8222-222222222222';

  const SOLICITUD = {
    servicioId: SERVICIO_ID,
    conductorUserId: CONDUCTOR_USER_ID,
    archivoPath: `servicios/${SERVICIO_ID}/vehiculo-final.jpg`,
    nota: 'Vehículo impecable listo para entrega',
  };

  beforeEach(() => {
    cambiarEstado = {
      execute: vi.fn(),
    };
    evidenciasRepo = {
      verificarConductorAsignado: vi.fn(),
      guardarUna: vi.fn(),
      eliminarPorId: vi.fn(),
      eliminarObjetoStorage: vi.fn(),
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
    await expect(useCase.execute(SOLICITUD)).rejects.toThrow(
      'No tienes autorización para gestionar este servicio',
    );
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
    await expect(useCase.execute(SOLICITUD)).rejects.toThrow(
      'No se puede finalizar el lavado porque el servicio no está en proceso de lavado',
    );
  });

  it('lanza 400 si el archivo de evidencia final no es una fotografía válida', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });

    await expect(
      useCase.execute({
        ...SOLICITUD,
        archivoPath: `servicios/${SERVICIO_ID}/video.mp4`,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('guarda evidencia fotográfica final y transiciona exitosamente a lavado_terminado', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });

    evidenciasRepo.guardarUna!.mockResolvedValue({
      id: 'evidencia-id-123',
      servicioId: SOLICITUD.servicioId,
      tipo: 'foto',
      archivoPath: SOLICITUD.archivoPath,
      nota: SOLICITUD.nota,
      subidoPor: SOLICITUD.conductorUserId,
      publicado: true,
    });

    cambiarEstado.execute!.mockResolvedValue({
      resultado: 'cambiado',
      estado: 'lavado_terminado',
    });

    const res = await useCase.execute(SOLICITUD);

    expect(evidenciasRepo.guardarUna).toHaveBeenCalledWith({
      servicioId: SOLICITUD.servicioId,
      tipo: 'foto',
      archivoPath: SOLICITUD.archivoPath,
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
      archivoPath: SOLICITUD.archivoPath,
      nota: SOLICITUD.nota,
      subidoPor: SOLICITUD.conductorUserId,
      publicado: true,
    });

    cambiarEstado.execute!.mockRejectedValue(new ConflictException('Estado modificado concurrentemente'));

    await expect(useCase.execute(SOLICITUD)).rejects.toThrow(ConflictException);

    expect(evidenciasRepo.guardarUna).toHaveBeenCalled();
    expect(evidenciasRepo.eliminarPorId).toHaveBeenCalledWith('evidencia-id-123');
  });

  it('si dos solicitudes simultáneas pasan el pre-chequeo, la segunda falla al guardar en BD antes de llegar a la compensación y no borra Storage', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });
    // Ambas pasaron la verificación previa en Storage antes de que la primera insertara
    evidenciasRepo.existeRutaRegistrada = vi.fn().mockResolvedValue(false);
    evidenciasRepo.verificarObjetoEnStorage = vi.fn().mockResolvedValue({ existe: true, tamano: 2048, mime: 'image/jpeg' });

    // La segunda solicitud choca con el índice único sobre archivo_url en la BD
    const errorUnicidad = new ConflictException('La evidencia ya fue registrada previamente');
    evidenciasRepo.guardarUna!.mockRejectedValue(errorUnicidad);

    await expect(useCase.execute(SOLICITUD)).rejects.toBe(errorUnicidad);

    // Debe fallar antes de invocar la transición
    expect(cambiarEstado.execute).not.toHaveBeenCalled();
    // No llega a la compensación de la transición y NO borra el objeto de Storage que la primera ya registró
    expect(evidenciasRepo.eliminarPorId).not.toHaveBeenCalled();
    expect(evidenciasRepo.eliminarObjetoStorage).not.toHaveBeenCalled();
  });

  it('si la transición falla y eliminarPorId también falla en la compensación, limpia Storage y relanza el error original de la transición', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });
    evidenciasRepo.guardarUna!.mockResolvedValue({
      id: 'evidencia-id-123',
      servicioId: SOLICITUD.servicioId,
      tipo: 'foto',
      archivoPath: SOLICITUD.archivoPath,
      nota: SOLICITUD.nota,
      subidoPor: SOLICITUD.conductorUserId,
      publicado: true,
    });

    const errorTransicion = new ConflictException('Estado modificado concurrentemente');
    cambiarEstado.execute!.mockRejectedValue(errorTransicion);

    // Simular que el borrado en base de datos también falla durante la compensación
    evidenciasRepo.eliminarPorId!.mockRejectedValue(new Error('Fallo de conexión al eliminar en DB'));

    // Debe relanzar el error original de la transición en lugar de ocultarlo con el error de eliminarPorId
    await expect(useCase.execute(SOLICITUD)).rejects.toBe(errorTransicion);

    expect(evidenciasRepo.eliminarPorId).toHaveBeenCalledWith('evidencia-id-123');
    expect(evidenciasRepo.eliminarObjetoStorage).toHaveBeenCalledWith(SOLICITUD.archivoPath);
  });

  // --- Pruebas de los 4 vectores de ataque IDOR / Path Traversal ---
  it('rechaza IDOR con ruta de otro servicio: servicios/OTRO-ID/x.jpg', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });

    await expect(
      useCase.execute({
        ...SOLICITUD,
        archivoPath: 'servicios/OTRO-ID/x.jpg',
      }),
    ).rejects.toThrow('La ruta de la fotografía final no pertenece al servicio indicado');

    expect(evidenciasRepo.guardarUna).not.toHaveBeenCalled();
  });

  it('rechaza URL externa: https://evil.com/x.jpg', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });

    await expect(
      useCase.execute({
        ...SOLICITUD,
        archivoPath: 'https://evil.com/x.jpg',
      }),
    ).rejects.toThrow('No se permiten URLs externas como fotografía final');

    expect(evidenciasRepo.guardarUna).not.toHaveBeenCalled();
  });

  it('rechaza ruta fuera del espacio de servicios: verificaciones/abc/foto.jpg', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });

    await expect(
      useCase.execute({
        ...SOLICITUD,
        archivoPath: 'verificaciones/abc/foto.jpg',
      }),
    ).rejects.toThrow('La ruta de la fotografía final no pertenece al servicio indicado');

    expect(evidenciasRepo.guardarUna).not.toHaveBeenCalled();
  });

  it('rechaza path traversal: servicios/OTRO/../x.jpg', async () => {
    evidenciasRepo.verificarConductorAsignado!.mockResolvedValue({
      asignado: true,
      conductorId: 'conductor-id',
      estado: 'lavado_en_proceso',
    });

    await expect(
      useCase.execute({
        ...SOLICITUD,
        archivoPath: 'servicios/OTRO/../x.jpg',
      }),
    ).rejects.toThrow('La ruta de la fotografía contiene secuencias de navegación no permitidas');

    expect(evidenciasRepo.guardarUna).not.toHaveBeenCalled();
  });
});
