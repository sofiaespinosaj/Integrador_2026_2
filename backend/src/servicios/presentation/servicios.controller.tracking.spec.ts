import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { ServiciosController } from './servicios.controller.js';
import type { ObtenerTrackingServicioUseCase } from '../application/obtener-tracking-servicio.use-case.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { ServicioTracking } from '../domain/servicio-tracking.js';

describe('ServiciosController · tracking y rate limit (HU12)', () => {
  const raiz = join(import.meta.dirname, '..', '..');
  const appModule = readFileSync(join(raiz, 'app.module.ts'), 'utf8');
  const controllerCode = readFileSync(join(import.meta.dirname, 'servicios.controller.ts'), 'utf8');

  it('AppModule define el límite con nombre «tracking_servicio» con 60 consultas por minuto', () => {
    expect(appModule).toMatch(
      /\{\s*name:\s*'tracking_servicio',\s*ttl:\s*60_000,\s*limit:\s*60\s*\}/,
    );
  });

  it('el endpoint :id/tracking aplica ThrottlerGuard y Throttle con «tracking_servicio»', () => {
    const bloqueTracking = /@Get\(':id\/tracking'\)[\s\S]*?tracking\(/.exec(controllerCode);
    expect(bloqueTracking).not.toBeNull();
    expect(bloqueTracking![0]).toContain('@UseGuards(ThrottlerGuard)');
    expect(bloqueTracking![0]).toContain('tracking_servicio');
  });

  it('tracking() delega correctamente en ObtenerTrackingServicioUseCase', async () => {
    const mockTracking: ServicioTracking = {
      servicioId: 'srv-1',
      estado: 'en_camino_recogida',
      recogida: { direccion: 'Cra 23', latitud: 5.06, longitud: -75.51 },
      entrega: { direccion: 'Cra 23', latitud: 5.06, longitud: -75.51 },
      indicacionesAcceso: null,
      lavadero: null,
      conductor: null,
      ultimaUbicacionConductor: null,
    };

    const mockUseCase = {
      execute: vi.fn().mockResolvedValue(mockTracking),
    } as unknown as ObtenerTrackingServicioUseCase;

    const controller = new ServiciosController(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      mockUseCase,
      {} as any,
    );

    const user = { id: 'usr-1', role: 'cliente' } as unknown as AuthUser;
    const resultado = await controller.tracking(user, 'srv-1');

    expect(mockUseCase.execute).toHaveBeenCalledWith('usr-1', 'srv-1');
    expect(resultado).toEqual(mockTracking);
  });
});
