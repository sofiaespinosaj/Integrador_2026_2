import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { IniciarLavadoUseCase } from './iniciar-lavado.use-case.js';
import type { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';
import type { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';

describe('IniciarLavadoUseCase', () => {
  let useCase: IniciarLavadoUseCase;
  let cambiarEstado: { execute: ReturnType<typeof vi.fn> };
  let evidenciasRepo: { guardarVarias: ReturnType<typeof vi.fn> };

  const SERVICIO_ID = '11111111-1111-4111-8111-111111111111';
  const CONDUCTOR_USER_ID = '22222222-2222-4222-8222-222222222222';
  const EVIDENCIAS = [
    { archivoUrl: 'https://storage.supabase.co/bucket/foto1.jpg', tipo: 'foto' as const, nota: 'Vehículo en bahía 1' },
  ];

  beforeEach(() => {
    cambiarEstado = { execute: vi.fn() };
    evidenciasRepo = { guardarVarias: vi.fn() };
    useCase = new IniciarLavadoUseCase(
      cambiarEstado as unknown as CambiarEstadoServicioUseCase,
      evidenciasRepo as unknown as EvidenciasLavadoRepositorio,
    );
  });

  it('inicia lavado, cambia estado a lavado_en_proceso y guarda evidencias', async () => {
    cambiarEstado.execute.mockResolvedValue({
      resultado: 'cambiado',
      estado: 'lavado_en_proceso',
    });
    evidenciasRepo.guardarVarias.mockResolvedValue([
      {
        id: 'ev-1',
        servicioId: SERVICIO_ID,
        tipo: 'foto',
        archivoUrl: EVIDENCIAS[0].archivoUrl,
        nota: EVIDENCIAS[0].nota,
        subidoPor: CONDUCTOR_USER_ID,
        publicado: true,
      },
    ]);

    const res = await useCase.execute({
      servicioId: SERVICIO_ID,
      conductorUserId: CONDUCTOR_USER_ID,
      evidencias: EVIDENCIAS,
    });

    expect(res).toEqual({
      resultado: 'cambiado',
      estado: 'lavado_en_proceso',
      evidenciasRegistradas: 1,
    });

    expect(cambiarEstado.execute).toHaveBeenCalledWith({
      servicioId: SERVICIO_ID,
      estadoEsperado: 'en_lavadero',
      estadoDestino: 'lavado_en_proceso',
      rol: 'conductor',
      actorId: CONDUCTOR_USER_ID,
    });

    expect(evidenciasRepo.guardarVarias).toHaveBeenCalledWith([
      {
        servicioId: SERVICIO_ID,
        tipo: 'foto',
        archivoUrl: EVIDENCIAS[0].archivoUrl,
        nota: 'Vehículo en bahía 1',
        subidoPor: CONDUCTOR_USER_ID,
        publicado: true,
      },
    ]);
  });

  it('rechaza si la lista de evidencias está vacía', async () => {
    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
        evidencias: [],
      }),
    ).rejects.toThrow(BadRequestException);

    expect(cambiarEstado.execute).not.toHaveBeenCalled();
    expect(evidenciasRepo.guardarVarias).not.toHaveBeenCalled();
  });

  it('no guarda evidencias si la transición de estado falla por conflicto', async () => {
    cambiarEstado.execute.mockRejectedValue(
      new ConflictException('El servicio no puede pasar de en_camino_lavadero a lavado_en_proceso'),
    );

    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
        evidencias: EVIDENCIAS,
      }),
    ).rejects.toThrow(ConflictException);

    expect(evidenciasRepo.guardarVarias).not.toHaveBeenCalled();
  });

  it('no guarda evidencias si el conductor no es el asignado', async () => {
    cambiarEstado.execute.mockRejectedValue(new NotFoundException('Servicio no encontrado'));

    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
        evidencias: EVIDENCIAS,
      }),
    ).rejects.toThrow(NotFoundException);

    expect(evidenciasRepo.guardarVarias).not.toHaveBeenCalled();
  });

  it('ejecuta compensación atómica revirtiendo estado a en_lavadero si guardarVarias falla', async () => {
    cambiarEstado.execute.mockResolvedValue({
      resultado: 'cambiado',
      estado: 'lavado_en_proceso',
    });
    evidenciasRepo.guardarVarias.mockRejectedValue(new Error('Fallo de conexión en BD'));

    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
        evidencias: EVIDENCIAS,
      }),
    ).rejects.toThrow('Fallo de conexión en BD');

    expect(cambiarEstado.execute).toHaveBeenNthCalledWith(1, {
      servicioId: SERVICIO_ID,
      estadoEsperado: 'en_lavadero',
      estadoDestino: 'lavado_en_proceso',
      rol: 'conductor',
      actorId: CONDUCTOR_USER_ID,
    });

    expect(cambiarEstado.execute).toHaveBeenNthCalledWith(2, {
      servicioId: SERVICIO_ID,
      estadoEsperado: 'lavado_en_proceso',
      estadoDestino: 'en_lavadero',
      rol: 'admin',
      actorId: 'compensacion-sistema',
    });
  });

  it('rechaza si se envían más de 8 evidencias', async () => {
    const muchas = Array.from({ length: 9 }, (_, i) => ({
      archivoPath: `servicios/${SERVICIO_ID}/foto${i}.jpg`,
      tipo: 'foto' as const,
    }));
    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
        evidencias: muchas,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza si la evidencia contiene path traversal o pertenece a otro servicio', async () => {
    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
        evidencias: [{ archivoPath: 'servicios/otro-servicio/foto.jpg' }],
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
