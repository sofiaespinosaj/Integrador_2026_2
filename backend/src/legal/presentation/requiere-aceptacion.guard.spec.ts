import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { contextoDe } from '../../../test/guard-context.js';
import type { AceptacionesService } from '../application/aceptaciones.service.js';
import { RequiereAceptacion } from './decorators/requiere-aceptacion.decorator.js';
import { RequiereAceptacionGuard } from './requiere-aceptacion.guard.js';

class Rutas {
  libre() {}

  @RequiereAceptacion('biometria')
  biometrica() {}

  @RequiereAceptacion('servicio')
  solicitarServicio() {}

  @RequiereAceptacion('terminos')
  sinMensajePropio() {}
}

@RequiereAceptacion('biometria')
class RutasBiometricas {
  cualquiera() {}
}

describe('RequiereAceptacionGuard', () => {
  let aceptoVigente: ReturnType<typeof vi.fn>;
  let guard: RequiereAceptacionGuard;

  beforeEach(() => {
    aceptoVigente = vi.fn().mockResolvedValue(false);
    guard = new RequiereAceptacionGuard(new Reflector(), { aceptoVigente } as unknown as AceptacionesService);
  });

  const con = (clase: new () => object, metodo: string) =>
    contextoDe(clase, metodo, { user: { id: 'u1', email: 'a@b.co', role: 'cliente' } });

  it('una ruta sin el decorador pasa sin consultar nada', async () => {
    await expect(guard.canActivate(con(Rutas, 'libre'))).resolves.toBe(true);
    expect(aceptoVigente).not.toHaveBeenCalled();
  });

  it.each([
    ['en el método', Rutas, 'biometrica'],
    ['en la clase', RutasBiometricas, 'cualquiera'],
  ] as const)('sin la autorización vigente → 403 (decorador %s)', async (_caso, clase, metodo) => {
    const intento = guard.canActivate(con(clase, metodo));
    await expect(intento).rejects.toThrow(ForbiddenException);
    await expect(intento).rejects.toThrow('Debes autorizar el tratamiento de tus datos biométricos');
    expect(aceptoVigente).toHaveBeenCalledWith('u1', 'biometria');
  });

  it('con la autorización vigente pasa', async () => {
    aceptoVigente.mockResolvedValue(true);
    await expect(guard.canActivate(con(Rutas, 'biometrica'))).resolves.toBe(true);
  });

  describe('política de servicio (HU28)', () => {
    const cuerpoDe = async (metodo: string) => {
      try {
        await guard.canActivate(con(Rutas, metodo));
      } catch (e) {
        expect(e).toBeInstanceOf(ForbiddenException);
        return (e as ForbiddenException).getResponse();
      }
      throw new Error('Se esperaba un 403');
    };

    it('sin la aceptación vigente → 403 con el mensaje y el código POLITICA_SERVICIO_PENDIENTE', async () => {
      expect(await cuerpoDe('solicitarServicio')).toEqual({
        message: 'Debes aceptar la política de servicio y cancelación',
        code: 'POLITICA_SERVICIO_PENDIENTE',
      });
      expect(aceptoVigente).toHaveBeenCalledWith('u1', 'servicio');
    });

    it('la autorización biométrica conserva su mensaje y NO lleva código (su cuerpo no cambia)', async () => {
      const cuerpo = (await cuerpoDe('biometrica')) as Record<string, unknown>;
      expect(cuerpo.message).toBe('Debes autorizar el tratamiento de tus datos biométricos antes de verificar tu identidad');
      expect(cuerpo).not.toHaveProperty('code');
    });

    it('un tipo sin mensaje propio conserva el genérico y sin código', async () => {
      const cuerpo = (await cuerpoDe('sinMensajePropio')) as Record<string, unknown>;
      expect(cuerpo.message).toBe('Debes aceptar este documento para continuar');
      expect(cuerpo).not.toHaveProperty('code');
    });

    it('con la versión vigente aceptada pasa', async () => {
      aceptoVigente.mockResolvedValue(true);
      await expect(guard.canActivate(con(Rutas, 'solicitarServicio'))).resolves.toBe(true);
    });

    it('con una versión anterior aceptada (la vigente no) → 403: aceptoVigente solo cuenta la vigente', async () => {
      // AceptacionesService.aceptoVigente devuelve falso si la versión aceptada no es la vigente.
      aceptoVigente.mockResolvedValue(false);
      await expect(guard.canActivate(con(Rutas, 'solicitarServicio'))).rejects.toThrow(
        'Debes aceptar la política de servicio y cancelación',
      );
    });

    it('sin versión vigente del documento → 403 igual (aceptoVigente devuelve falso)', async () => {
      aceptoVigente.mockResolvedValue(false);
      expect(await cuerpoDe('solicitarServicio')).toMatchObject({ code: 'POLITICA_SERVICIO_PENDIENTE' });
    });
  });
});
