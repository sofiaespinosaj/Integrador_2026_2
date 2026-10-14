import { describe, expect, it } from 'vitest';
import { estadoDe } from './estado';
import type { AuthUser } from './tipos';

const usuario = (cambios: Partial<AuthUser>): AuthUser => ({
  id: 'u1',
  email: 'a@b.co',
  role: 'cliente',
  profileCompleted: true,
  identidadVerificada: true,
  politicasPendientes: [],
  ...cambios,
});

describe('estadoDe (HU32, design.md §6.2)', () => {
  describe('eliminación a medias (HU33)', () => {
    it('estadoCuenta = eliminando gana sobre todo lo demás, incluso sin rol o con documentos pendientes', () => {
      expect(estadoDe(usuario({ estadoCuenta: 'eliminando' }))).toBe('eliminacionPendiente');
      expect(estadoDe(usuario({ estadoCuenta: 'eliminando', role: null }))).toBe('eliminacionPendiente');
      expect(
        estadoDe(usuario({ estadoCuenta: 'eliminando', politicasPendientes: ['terminos'], identidadVerificada: false })),
      ).toBe('eliminacionPendiente');
    });

    it('activa o sin el campo (servidor anterior) no cambian el flujo de siempre', () => {
      expect(estadoDe(usuario({ estadoCuenta: 'activa' }))).toBe('conSesion');
      expect(estadoDe(usuario({}))).toBe('conSesion');
    });

    it('desactivada (revocó la autorización biométrica) → pantalla de cuenta desactivada, antes que «sin verificar»', () => {
      // Al revocar, la identidad queda sin verificar: debe ver «Tu cuenta está desactivada», no «Verifica tu identidad».
      expect(estadoDe(usuario({ estadoCuenta: 'desactivada', identidadVerificada: false }))).toBe('cuentaDesactivada');
      expect(estadoDe(usuario({ estadoCuenta: 'desactivada', politicasPendientes: ['privacidad'] }))).toBe('cuentaDesactivada');
      expect(estadoDe(usuario({ estadoCuenta: 'desactivada', role: 'conductor', identidadVerificada: false }))).toBe('cuentaDesactivada');
    });
  });

  it('sin rol → completar registro, aunque falte todo lo demás', () => {
    expect(estadoDe(usuario({ role: null, identidadVerificada: false, politicasPendientes: ['terminos'] }))).toBe('sinRol');
  });

  it('con documentos pendientes → re-aceptación, antes que la verificación (RF-12)', () => {
    expect(estadoDe(usuario({ politicasPendientes: ['privacidad'], identidadVerificada: false }))).toBe(
      'politicasPendientes',
    );
  });

  it('al día pero sin verificar → «Verifica tu identidad» (RF-37, CA-21)', () => {
    expect(estadoDe(usuario({ identidadVerificada: false }))).toBe('sinVerificar');
    expect(estadoDe(usuario({ role: 'conductor', identidadVerificada: false }))).toBe('sinVerificar');
  });

  it('el perfil guardado sin verificar no alcanza para entrar (S-1)', () => {
    expect(estadoDe(usuario({ profileCompleted: true, identidadVerificada: false }))).toBe('sinVerificar');
  });

  it('al día y verificada → Home', () => {
    expect(estadoDe(usuario({}))).toBe('conSesion');
  });

  it('el administrador no se verifica con Didit', () => {
    expect(estadoDe(usuario({ role: 'admin', identidadVerificada: false, profileCompleted: false }))).toBe('conSesion');
  });
});
