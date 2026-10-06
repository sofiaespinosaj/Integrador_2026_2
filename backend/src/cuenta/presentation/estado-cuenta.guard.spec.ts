import {
  ConflictException,
  ForbiddenException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { contextoDe } from '../../../test/guard-context.js';
import { Public } from '../../auth/presentation/decorators/public.decorator.js';
import type { EstadoCuentaRepository } from '../application/estado-cuenta.repository.js';
import type { EstadoCuenta, FilaEstadoCuenta } from '../domain/estado-cuenta.js';
import { ExigeReaceptacionBiometrica, PermiteCuenta } from './decorators/permite-cuenta.decorator.js';
import { EstadoCuentaGuard } from './estado-cuenta.guard.js';

// Rutas de prueba con cada combinación de decoradores.
class Rutas {
  normal() {}
  @PermiteCuenta('desactivada', 'eliminando')
  ambas() {}
  @PermiteCuenta('desactivada')
  soloDesactivada() {}
  @PermiteCuenta('desactivada')
  @ExigeReaceptacionBiometrica()
  verificacion() {}
  @Public()
  publica() {}
}

const fila = (estado: EstadoCuenta, extra: Partial<FilaEstadoCuenta> = {}): FilaEstadoCuenta => ({
  estado,
  biometriaRevocadaAt: null,
  biometriaReaceptadaAt: null,
  ...extra,
});

function preparar(resultado: FilaEstadoCuenta | null | Error) {
  const repo = {
    estadoDe: vi.fn(async () => {
      if (resultado instanceof Error) throw resultado;
      return resultado;
    }),
  };
  const guard = new EstadoCuentaGuard(new Reflector(), repo as unknown as EstadoCuentaRepository);
  const req: Record<string, unknown> = { user: { id: 'user-1', email: 'a@b.co', role: 'cliente' } };
  const pasa = (metodo: keyof Rutas) => guard.canActivate(contextoDe(Rutas, metodo, req));
  return { repo, req, pasa };
}

const respuesta = async (promesa: Promise<unknown>) => {
  try {
    await promesa;
  } catch (e) {
    return e as Error & { getResponse: () => unknown; getStatus: () => number };
  }
  throw new Error('Se esperaba un error');
};

describe('EstadoCuentaGuard', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  it('una ruta pública no consulta nada', async () => {
    const { pasa, repo } = preparar(null);
    await expect(pasa('publica')).resolves.toBe(true);
    expect(repo.estadoDe).not.toHaveBeenCalled();
  });

  it('sin fila = cuenta activa: pasa y deja el estado en la petición', async () => {
    const { pasa, req } = preparar(null);
    await expect(pasa('normal')).resolves.toBe(true);
    expect(req.estadoCuenta).toBe('activa');
  });

  it('consulta por el id del TOKEN (req.user.id) en cada petición, sin caché', async () => {
    const { pasa, repo } = preparar(fila('activa'));
    await pasa('normal');
    await pasa('normal');
    expect(repo.estadoDe).toHaveBeenCalledTimes(2);
    expect(repo.estadoDe).toHaveBeenCalledWith('user-1');
  });

  it('cuenta eliminada → 401 «Tu sesión expiró» en CUALQUIER ruta, también las que permiten otros estados', async () => {
    const { pasa } = preparar(fila('eliminada'));
    for (const ruta of ['normal', 'ambas', 'soloDesactivada', 'verificacion'] as const) {
      const e = await respuesta(pasa(ruta));
      expect(e).toBeInstanceOf(UnauthorizedException);
      expect(e.message).toBe('Tu sesión expiró. Inicia sesión de nuevo');
    }
  });

  describe('FALLA CERRADO', () => {
    it('si no puede leer estado_cuenta → 503 ESTADO_CUENTA_NO_DISPONIBLE y no deja pasar', async () => {
      const { pasa } = preparar(new Error('No se pudo leer el estado de la cuenta (08006)'));
      const e = await respuesta(pasa('normal'));
      expect(e).toBeInstanceOf(ServiceUnavailableException);
      expect(e.getResponse()).toMatchObject({
        message: 'Servicio no disponible. Intenta de nuevo en unos minutos',
        code: 'ESTADO_CUENTA_NO_DISPONIBLE',
      });
    });

    it('tampoco deja pasar a rutas que permitirían estados especiales', async () => {
      const { pasa } = preparar(new Error('x'));
      await expect(pasa('ambas')).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(pasa('soloDesactivada')).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('cuenta desactivada', () => {
    it('ruta sin permiso → 403 CUENTA_DESACTIVADA', async () => {
      const { pasa } = preparar(fila('desactivada'));
      const e = await respuesta(pasa('normal'));
      expect(e).toBeInstanceOf(ForbiddenException);
      expect(e.getResponse()).toMatchObject({ code: 'CUENTA_DESACTIVADA' });
    });

    it('ruta que la permite → pasa', async () => {
      const { pasa, req } = preparar(fila('desactivada'));
      await expect(pasa('ambas')).resolves.toBe(true);
      await expect(pasa('soloDesactivada')).resolves.toBe(true);
      expect(req.estadoCuenta).toBe('desactivada');
    });

    it('verificación de identidad sin nueva aceptación → 403 REACEPTACION_BIOMETRICA_PENDIENTE', async () => {
      const { pasa } = preparar(fila('desactivada', { biometriaRevocadaAt: '2026-10-06T10:00:00Z' }));
      const e = await respuesta(pasa('verificacion'));
      expect(e).toBeInstanceOf(ForbiddenException);
      expect(e.getResponse()).toMatchObject({ code: 'REACEPTACION_BIOMETRICA_PENDIENTE' });
    });

    it('verificación con la nueva aceptación posterior a la revocación → pasa', async () => {
      const { pasa } = preparar(
        fila('desactivada', {
          biometriaRevocadaAt: '2026-10-06T10:00:00Z',
          biometriaReaceptadaAt: '2026-10-06T11:00:00Z',
        }),
      );
      await expect(pasa('verificacion')).resolves.toBe(true);
    });

    it('una aceptación ANTERIOR a la revocación no cuenta', async () => {
      const { pasa } = preparar(
        fila('desactivada', {
          biometriaRevocadaAt: '2026-10-06T10:00:00Z',
          biometriaReaceptadaAt: '2026-10-05T09:00:00Z',
        }),
      );
      await expect(pasa('verificacion')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('con la cuenta activa, la verificación no exige reaceptación', async () => {
      const { pasa } = preparar(fila('activa'));
      await expect(pasa('verificacion')).resolves.toBe(true);
    });
  });

  describe('eliminación a medias', () => {
    it('ruta sin permiso → 409 ELIMINACION_EN_CURSO', async () => {
      const { pasa } = preparar(fila('eliminando'));
      const e = await respuesta(pasa('normal'));
      expect(e).toBeInstanceOf(ConflictException);
      expect(e.getResponse()).toMatchObject({ code: 'ELIMINACION_EN_CURSO' });
    });

    it('una ruta que solo permite «desactivada» tampoco deja pasar a una cuenta que se está eliminando', async () => {
      const { pasa } = preparar(fila('eliminando'));
      await expect(pasa('soloDesactivada')).rejects.toBeInstanceOf(ConflictException);
    });

    it('ruta que la permite (/me, reintento, cierre de sesión) → pasa', async () => {
      const { pasa } = preparar(fila('eliminando'));
      await expect(pasa('ambas')).resolves.toBe(true);
    });
  });
});
