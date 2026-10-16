import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TransicionServicioController } from './transicion-servicio.controller.js';
import type { CambiarEstadoServicioUseCase } from '../application/cambiar-estado-servicio.use-case.js';
import type { RegistrarLlegadaLavaderoUseCase } from '../application/registrar-llegada-lavadero.use-case.js';
import type { IniciarLavadoUseCase } from '../application/iniciar-lavado.use-case.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

describe('TransicionServicioController', () => {
  let controller: TransicionServicioController;
  let cambiarEstado: { execute: ReturnType<typeof vi.fn> };
  let registrarLlegada: { execute: ReturnType<typeof vi.fn> };
  let iniciarLavado: { execute: ReturnType<typeof vi.fn> };

  const SERVICIO_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const CONDUCTOR_USER: AuthUser = {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    email: 'conductor@lavacart.com',
    role: 'conductor',
  };

  beforeEach(() => {
    cambiarEstado = { execute: vi.fn() };
    registrarLlegada = { execute: vi.fn() };
    iniciarLavado = { execute: vi.fn() };

    controller = new TransicionServicioController(
      cambiarEstado as unknown as CambiarEstadoServicioUseCase,
      registrarLlegada as unknown as RegistrarLlegadaLavaderoUseCase,
      iniciarLavado as unknown as IniciarLavadoUseCase,
    );
  });

  it('delega en registrarLlegada al invocar llegadaLavadero', async () => {
    registrarLlegada.execute.mockResolvedValue({
      resultado: 'cambiado',
      estado: 'en_lavadero',
    });

    const res = await controller.llegadaLavadero(CONDUCTOR_USER, SERVICIO_ID);

    expect(res).toEqual({
      resultado: 'cambiado',
      estado: 'en_lavadero',
    });
    expect(registrarLlegada.execute).toHaveBeenCalledWith({
      servicioId: SERVICIO_ID,
      conductorUserId: CONDUCTOR_USER.id,
    });
  });

  it('delega en iniciarLavado al invocar iniciarLavado', async () => {
    const dto = {
      evidencias: [
        {
          archivoUrl: 'https://storage.supabase.co/bucket/ev-1.jpg',
          tipo: 'foto' as const,
          nota: 'Vehículo recibido en lavadero',
        },
      ],
    };

    iniciarLavado.execute.mockResolvedValue({
      resultado: 'cambiado',
      estado: 'lavado_en_proceso',
      evidenciasRegistradas: 1,
    });

    const res = await controller.iniciarLavado(CONDUCTOR_USER, SERVICIO_ID, dto);

    expect(res).toEqual({
      resultado: 'cambiado',
      estado: 'lavado_en_proceso',
      evidenciasRegistradas: 1,
    });
    expect(iniciarLavado.execute).toHaveBeenCalledWith({
      servicioId: SERVICIO_ID,
      conductorUserId: CONDUCTOR_USER.id,
      evidencias: dto.evidencias,
    });
  });
});
