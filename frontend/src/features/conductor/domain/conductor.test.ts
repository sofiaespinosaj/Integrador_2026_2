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

  it('retorna "aprobado" con etiqueta "Verificado" cuando el estadoVerificacion es "verificado"', () => {
    const usuario: AuthUser = {
      ...usuarioBase,
      numeroLicencia: '12345678',
      estadoVerificacion: 'verificado' as any,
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

  it('retorna "en_revision" cuando el número de licencia es idéntico a la cédula colombiana', () => {
    const usuario: AuthUser = {
      ...usuarioBase,
      documentNumber: '1098765432',
      numeroLicencia: '1098765432',
      estadoVerificacion: 'pendiente',
    };
    const info = obtenerEstadoLicencia(usuario);
    expect(info.estado).toBe('en_revision');
    expect(info.etiqueta).toBe('En revisión');
  });

  it('retorna "en_revision" si la consulta de BD en vivo (detalleLicencia) reporta licencia pendiente', () => {
    const detalleLicenciaMock: any = {
      conductor_id: 'cond-1',
      cedula: '1098765432',
      estado_verificacion: 'pendiente',
      licencia: {
        id: 'lic-1',
        numero_licencia: '1098765432',
        estado: 'pendiente',
      },
    };
    const info = obtenerEstadoLicencia(usuarioBase, detalleLicenciaMock);
    expect(info.estado).toBe('en_revision');
    expect(info.etiqueta).toBe('En revisión');
  });

  it('retorna "aprobado" si la consulta de BD en vivo reporta licencia aprobada', () => {
    const detalleLicenciaMock: any = {
      conductor_id: 'cond-1',
      cedula: '1098765432',
      estado_verificacion: 'aprobado',
      licencia: {
        id: 'lic-1',
        numero_licencia: '1098765432',
        estado: 'aprobada',
      },
    };
    const info = obtenerEstadoLicencia(usuarioBase, detalleLicenciaMock);
    expect(info.estado).toBe('aprobado');
    expect(info.etiqueta).toBe('Verificado');
  });
});
