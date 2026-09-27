import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Rol } from '../../domain/rol.js';
import { AllowWithoutRole } from '../decorators/allow-without-role.decorator.js';
import { Public } from '../decorators/public.decorator.js';
import { Roles } from '../decorators/roles.decorator.js';
import { RolesGuard } from './roles.guard.js';
import { contextoDe } from '../../../../test/guard-context.js';

class Rutas {
  @Public()
  publica() {}

  cualquierRol() {}

  @Roles('admin')
  soloAdmin() {}

  @AllowWithoutRole()
  sinRolPermitido() {}
}

const guard = new RolesGuard(new Reflector());
const con = (metodo: string, role: Rol | null) =>
  contextoDe(Rutas, metodo, { user: { profileCompleted: false, id: 'u1', email: 'a@b.co', role } });

describe('RolesGuard', () => {
  it('deja pasar una ruta @Public() aunque no haya usuario', () => {
    expect(guard.canActivate(contextoDe(Rutas, 'publica', {}))).toBe(true);
  });

  it.each(['cliente', 'conductor', 'admin'] as const)(
    'deja pasar a %s en una ruta sin @Roles',
    (role) => {
      expect(guard.canActivate(con('cualquierRol', role))).toBe(true);
    },
  );

  it.each(['cliente', 'conductor'] as const)(
    'responde 403 «No tienes permiso…» a %s en una ruta @Roles("admin")',
    (role) => {
      const intento = () => guard.canActivate(con('soloAdmin', role));
      expect(intento).toThrow(ForbiddenException);
      expect(intento).toThrow('No tienes permiso para esta acción');
    },
  );

  it('deja pasar a admin en una ruta @Roles("admin")', () => {
    expect(guard.canActivate(con('soloAdmin', 'admin'))).toBe(true);
  });

  describe('usuario sin rol (RF-33)', () => {
    it.each(['cualquierRol', 'soloAdmin'])(
      'responde 403 «Completa tu registro…» en %s',
      (metodo) => {
        const intento = () => guard.canActivate(con(metodo, null));
        expect(intento).toThrow(ForbiddenException);
        expect(intento).toThrow('Completa tu registro para continuar');
      },
    );

    it('deja pasar en una ruta @AllowWithoutRole()', () => {
      expect(guard.canActivate(con('sinRolPermitido', null))).toBe(true);
    });
  });
});
