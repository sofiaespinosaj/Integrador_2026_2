import { describe, expect, it } from 'vitest';
import { ESTADOS_EN_CURSO_CONDUCTOR, idServicioParaUbicacion, obtenerEstadoLicencia } from './conductor';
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

describe('idServicioParaUbicacion (HU29)', () => {
  it.each(['conductor_asignado', 'en_camino_recogida', 'inspeccion_inicial', 'en_camino_lavadero', 'en_lavadero', 'lavado_en_proceso', 'lavado_terminado', 'en_camino_regreso'])(
    'servicio en curso (%s) → su id',
    (estado) => {
      expect(idServicioParaUbicacion({ id: 's-1', estado })).toBe('s-1');
    },
  );

  it.each(['cancelado', 'solicitado', 'servicio_finalizado', 'otro_estado', ''])('estado %j → sin servicio (undefined)', (estado) => {
    expect(idServicioParaUbicacion({ id: 's-1', estado })).toBeUndefined();
  });

  it.each([null, undefined])('sin servicio (%s) → undefined', (servicio) => {
    expect(idServicioParaUbicacion(servicio)).toBeUndefined();
  });

  it('la lista de estados en curso tiene los ocho de conductor_asignado a en_camino_regreso', () => {
    expect([...ESTADOS_EN_CURSO_CONDUCTOR]).toEqual([
      'conductor_asignado',
      'en_camino_recogida',
      'inspeccion_inicial',
      'en_camino_lavadero',
      'en_lavadero',
      'lavado_en_proceso',
      'lavado_terminado',
      'en_camino_regreso',
    ]);
  });
});
