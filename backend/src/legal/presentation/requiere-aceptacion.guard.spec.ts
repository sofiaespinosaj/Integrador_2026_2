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
});
