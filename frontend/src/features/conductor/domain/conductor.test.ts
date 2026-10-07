import { describe, expect, it } from 'vitest';
import { obtenerEstadoLicencia } from './conductor';
import type { AuthUser } from '@/features/auth/domain/tipos';

describe('obtenerEstadoLicencia', () => {
  const usuarioBase: AuthUser = {
    id: 'user-1',
    email: 'conductor@lavacarti.com',
    role: 'conductor',
    profileCompleted: true,
    identidadVerificada: true,
    politicasPendientes: [],
  };

  it('retorna "sin_registrar" si el usuario no tiene datos de licencia', () => {
    const info = obtenerEstadoLicencia(usuarioBase);
    expect(info.estado).toBe('sin_registrar');
    expect(info.etiqueta).toBe('Sin registrar');
  });

  it('retorna "en_revision" cuando el estadoVerificacion es "pendiente"', () => {
    const usuario: AuthUser = {
      ...usuarioBase,
      numeroLicencia: '12345678',
      estadoVerificacion: 'pendiente',
    };
    const info = obtenerEstadoLicencia(usuario);
    expect(info.estado).toBe('en_revision');
    expect(info.etiqueta).toBe('En revisión');
    expect(info.descripcion).toContain('RUNT y antecedentes');
  });

  it('retorna "en_revision" si tiene número de licencia aunque no tenga estadoVerificacion explícito', () => {
    const usuario: AuthUser = {
      ...usuarioBase,
      numeroLicencia: '12345678',
    };
    const info = obtenerEstadoLicencia(usuario);
    expect(info.estado).toBe('en_revision');
    expect(info.etiqueta).toBe('En revisión');
  });

  it('retorna "aprobado" con etiqueta "Verificado" cuando el estadoVerificacion es "aprobado"', () => {
    const usuario: AuthUser = {
      ...usuarioBase,
      numeroLicencia: '12345678',
      estadoVerificacion: 'aprobado',
    };
    const info = obtenerEstadoLicencia(usuario);
    expect(info.estado).toBe('aprobado');
    expect(info.etiqueta).toBe('Verificado');
  });

  it('retorna "rechazado" cuando el estadoVerificacion es "rechazado"', () => {
    const usuario: AuthUser = {
      ...usuarioBase,
      numeroLicencia: '12345678',
      estadoVerificacion: 'rechazado',
    };
    const info = obtenerEstadoLicencia(usuario);
    expect(info.estado).toBe('rechazado');
    expect(info.etiqueta).toBe('Rechazado');
  });
});
