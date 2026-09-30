import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { contextoDe } from '../../../test/guard-context.js';
import type { Rol } from '../../auth/domain/rol.js';
import { Public } from '../../auth/presentation/decorators/public.decorator.js';
import type { AceptacionesService } from '../application/aceptaciones.service.js';
import { PermitePoliticasPendientes } from './decorators/permite-politicas-pendientes.decorator.js';
import { PoliticasGuard } from './politicas.guard.js';

class Rutas {
  @Public()
  publica() {}

  protegida() {}

  @PermitePoliticasPendientes()
  permitida() {}
}

@PermitePoliticasPendientes()
class RutasPermitidas {
  cualquiera() {}
}

describe('PoliticasGuard', () => {
  let tiposPendientes: ReturnType<typeof vi.fn>;
  let guard: PoliticasGuard;

  beforeEach(() => {
    tiposPendientes = vi.fn().mockResolvedValue([]);
    guard = new PoliticasGuard(new Reflector(), { tiposPendientes } as unknown as AceptacionesService);
  });

  const con = (metodo: string, role: Rol | null, clase: new () => object = Rutas) =>
    contextoDe(clase, metodo, { user: { profileCompleted: false, id: 'u1', email: 'a@b.co', role } });

  it('deja pasar una ruta @Public() sin consultar nada', async () => {
    await expect(guard.canActivate(contextoDe(Rutas, 'publica', {}))).resolves.toBe(true);
    expect(tiposPendientes).not.toHaveBeenCalled();
  });

  it('deja pasar una cuenta sin rol (la maneja RolesGuard)', async () => {
    await expect(guard.canActivate(con('protegida', null))).resolves.toBe(true);
    expect(tiposPendientes).not.toHaveBeenCalled();
  });

  it('deja pasar a quien no tiene documentos pendientes', async () => {
    await expect(guard.canActivate(con('protegida', 'cliente'))).resolves.toBe(true);
    expect(tiposPendientes).toHaveBeenCalledWith('u1', 'cliente');
  });

  it('403 con documentos pendientes (RF-13)', async () => {
    tiposPendientes.mockResolvedValue(['privacidad']);
    const intento = guard.canActivate(con('protegida', 'conductor'));
    await expect(intento).rejects.toThrow(ForbiddenException);
    await expect(intento).rejects.toThrow('Debes aceptar la nueva versión de nuestras políticas');
  });

  it.each([
    ['en el método', 'permitida', Rutas],
    ['en la clase', 'cualquiera', RutasPermitidas],
  ] as const)('@PermitePoliticasPendientes() %s deja pasar con pendientes', async (_caso, metodo, clase) => {
    tiposPendientes.mockResolvedValue(['terminos']);
    await expect(guard.canActivate(con(metodo, 'cliente', clase))).resolves.toBe(true);
    expect(tiposPendientes).not.toHaveBeenCalled();
  });
});
