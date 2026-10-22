import { describe, expect, it } from 'vitest';
import { estadoDe } from './estado';
import type { AuthUser } from './tipos';

describe('estadoDe - Rol Lavadero (HU20)', () => {
  const baseUser: AuthUser = {
    id: 'usr-lav-1',
    email: 'aliado@lavacarti.com',
    role: 'lavadero',
    profileCompleted: false,
    identidadVerificada: false,
    politicasPendientes: [],
  };

  it('permite conSesion a un usuario con rol lavadero sin exigir verificación facial Didit', () => {
    const estado = estadoDe(baseUser);
    expect(estado).toBe('conSesion');
  });

  it('devuelve politicasPendientes si el lavadero tiene documentos por aceptar', () => {
    const estado = estadoDe({
      ...baseUser,
      politicasPendientes: ['terminos'],
    });
    expect(estado).toBe('politicasPendientes');
  });

  it('devuelve sinRol si el usuario no tiene rol asignado', () => {
    const estado = estadoDe({
      ...baseUser,
      role: null,
    });
    expect(estado).toBe('sinRol');
  });

  it('conductor sin verificar sigue requiriendo sinVerificar', () => {
    const estado = estadoDe({
      ...baseUser,
      role: 'conductor',
      identidadVerificada: false,
    });
    expect(estado).toBe('sinVerificar');
  });

  it('cliente sin verificar sigue requiriendo sinVerificar', () => {
    const estado = estadoDe({
      ...baseUser,
      role: 'cliente',
      identidadVerificada: false,
    });
    expect(estado).toBe('sinVerificar');
  });
});
