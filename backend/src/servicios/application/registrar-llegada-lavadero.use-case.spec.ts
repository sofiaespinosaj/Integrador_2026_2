import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { RegistrarLlegadaLavaderoUseCase } from './registrar-llegada-lavadero.use-case.js';
import type { CambiarEstadoServicioUseCase } from './cambiar-estado-servicio.use-case.js';

describe('RegistrarLlegadaLavaderoUseCase', () => {
  let useCase: RegistrarLlegadaLavaderoUseCase;
  let cambiarEstado: { execute: ReturnType<typeof vi.fn> };

  const SERVICIO_ID = '11111111-1111-4111-8111-111111111111';
  const CONDUCTOR_USER_ID = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    cambiarEstado = {
      execute: vi.fn(),
    };
    useCase = new RegistrarLlegadaLavaderoUseCase(
      cambiarEstado as unknown as CambiarEstadoServicioUseCase,
    );
  });

  it('transiciona exitosamente de en_camino_lavadero a en_lavadero', async () => {
    cambiarEstado.execute.mockResolvedValue({
      resultado: 'cambiado',
      estado: 'en_lavadero',
    });

    const resultado = await useCase.execute({
      servicioId: SERVICIO_ID,
      conductorUserId: CONDUCTOR_USER_ID,
    });

    expect(resultado).toMatchObject({
      resultado: 'cambiado',
      estado: 'en_lavadero',
    });
    expect(resultado.timestamp).toBeDefined();
    expect(resultado.fechaHoraIngreso).toBeDefined();
    expect(cambiarEstado.execute).toHaveBeenCalledWith({
      servicioId: SERVICIO_ID,
      estadoEsperado: 'en_camino_lavadero',
      estadoDestino: 'en_lavadero',
      rol: 'conductor',
      actorId: CONDUCTOR_USER_ID,
    });
  });

  it('propaga ConflictException si el servicio no estaba en en_camino_lavadero', async () => {
    cambiarEstado.execute.mockRejectedValue(
      new ConflictException('El servicio no puede pasar de solicitado a en_lavadero'),
    );

    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('propaga NotFoundException si el conductor no es el asignado al servicio', async () => {
    cambiarEstado.execute.mockRejectedValue(new NotFoundException('Servicio no encontrado'));

    await expect(
      useCase.execute({
        servicioId: SERVICIO_ID,
        conductorUserId: CONDUCTOR_USER_ID,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});
