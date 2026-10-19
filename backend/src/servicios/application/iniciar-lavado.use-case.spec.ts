import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { IniciarLavadoUseCase } from './iniciar-lavado.use-case.js';
import type { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';
import type { EvidenciasLavadoRepositorio } from '../domain/evidencias-lavado.repositorio.js';

describe('IniciarLavadoUseCase', () => {
  let useCase: IniciarLavadoUseCase;
  let cambiarEstado: { execute: ReturnType<typeof vi.fn> };
  let evidenciasRepo: {
    guardarVarias: ReturnType<typeof vi.fn>;
    eliminarPorId: ReturnType<typeof vi.fn>;
  };

  const SERVICIO_ID = '11111111-1111-4111-8111-111111111111';
  const CONDUCTOR_USER_ID = '22222222-2222-4222-8222-222222222222';
  const EVIDENCIAS = [
    {
      archivoPath: `servicios/${SERVICIO_ID}/foto1.jpg`,
      tipo: 'foto' as const,
      nota: 'Vehículo en bahía 1',
    },
  ];

  beforeEach(() => {
    cambiarEstado = { execute: vi.fn() };
    evidenciasRepo = {
      guardarVarias: vi.fn(),
      eliminarPorId: vi.fn(),
    };
    useCase = new IniciarLavadoUseCase(
      cambiarEstado as unknown as CambiarEstadoServicioUseCase,
      evidenciasRepo as unknown as EvidenciasLavadoRepositorio,
    );
  });

  it('guarda evidencias primero y luego transiciona a lavado_en_proceso', async () => {
    evidenciasRepo.guardarVarias.mockResolvedValue([
      {
        id: 'ev-1',
        servicioId: SERVICIO_ID,
        tipo: 'foto',
        archivoPath: EVIDENCIAS[0].archivoPath,
        nota: EVIDENCIAS[0].nota,
        subidoPor: CONDUCTOR_USER_ID,
        publicado: true,
      },
    ]);
    cambiarEstado.execute.mockResolvedValue({
      resultado: 'cambiado',
      estado: 'lavado_en_proceso',
    });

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

    expect(evidenciasRepo.guardarVarias).toHaveBeenCalledWith([
      {
        servicioId: SERVICIO_ID,
        tipo: 'foto',
        archivoPath: EVIDENCIAS[0].archivoPath,
        nota: 'Vehículo en bahía 1',
        subidoPor: CONDUCTOR_USER_ID,
        publicado: true,
      },
    ]);

    expect(cambiarEstado.execute).toHaveBeenCalledWith({
      servicioId: SERVICIO_ID,
      estadoEsperado: 'en_lavadero',
      estadoDestino: 'lavado_en_proceso',
      rol: 'conductor',
      actorId: CONDUCTOR_USER_ID,
    });
  });

  it('rechaza si la lista de evidencias está vacía', async () => {
    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
        evidencias: [],
      }),
    ).rejects.toThrow(BadRequestException);

    expect(evidenciasRepo.guardarVarias).not.toHaveBeenCalled();
    expect(cambiarEstado.execute).not.toHaveBeenCalled();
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

  it('ejecuta compensación atómica eliminando evidencias si la transición de estado falla', async () => {
    evidenciasRepo.guardarVarias.mockResolvedValue([
      {
        id: 'ev-1',
        servicioId: SERVICIO_ID,
        tipo: 'foto',
        archivoPath: EVIDENCIAS[0].archivoPath,
        nota: null,
        subidoPor: CONDUCTOR_USER_ID,
        publicado: true,
      },
    ]);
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

    expect(evidenciasRepo.eliminarPorId).toHaveBeenCalledWith('ev-1');
  });

  // --- Pruebas de los 4 vectores de ataque IDOR / Path Traversal ---
  it('rechaza IDOR con ruta de otro servicio: servicios/OTRO-ID/x.jpg', async () => {
    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
        evidencias: [{ archivoPath: 'servicios/OTRO-ID/x.jpg' }],
      }),
    ).rejects.toThrow('La ruta de la evidencia no pertenece al servicio indicado');

    expect(evidenciasRepo.guardarVarias).not.toHaveBeenCalled();
  });

  it('rechaza URL externa: https://evil.com/x.jpg', async () => {
    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
        evidencias: [{ archivoPath: 'https://evil.com/x.jpg' }],
      }),
    ).rejects.toThrow('No se permiten URLs externas como evidencia');

    expect(evidenciasRepo.guardarVarias).not.toHaveBeenCalled();
  });

  it('rechaza ruta de otro módulo: verificaciones/abc/foto.jpg', async () => {
    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
        evidencias: [{ archivoPath: 'verificaciones/abc/foto.jpg' }],
      }),
    ).rejects.toThrow('La ruta de la evidencia no pertenece al servicio indicado');

    expect(evidenciasRepo.guardarVarias).not.toHaveBeenCalled();
  });

  it('rechaza path traversal: servicios/OTRO/../x.jpg', async () => {
    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
        evidencias: [{ archivoPath: 'servicios/OTRO/../x.jpg' }],
      }),
    ).rejects.toThrow('La ruta de la evidencia contiene secuencias de navegación no permitidas');

    expect(evidenciasRepo.guardarVarias).not.toHaveBeenCalled();
  });
});
