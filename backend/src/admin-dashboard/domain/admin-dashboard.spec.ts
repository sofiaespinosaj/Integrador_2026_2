import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { GUARDS_METADATA, METHOD_METADATA } from '@nestjs/common/constants.js';
import { RequestMethod } from '@nestjs/common';
import { origenesPermitidos } from './cors.js';
import {
  clasificarConductor,
  enmascarar,
  evaluarConfianza,
  normalizarPaginacion,
  promedioPorEtapa,
  resolverRango,
  ordenarAlertas,
  type AlertaDto,
  type FilaEvento,
} from './admin-dashboard.js';
import { AdminDashboardController } from '../presentation/admin-dashboard.controller.js';
import { AdministradorGuard } from '../presentation/administrador.guard.js';
import { ThrottlerGuard } from '@nestjs/throttler';

const ev = (servicioId: string, estado: FilaEvento['estado'], iso: string, id = `${servicioId}-${estado}`): FilaEvento => ({
  id,
  servicioId,
  estado,
  createdAt: iso,
});

describe('promedioPorEtapa', () => {
  it('promedia el tiempo entre hitos consecutivos en minutos', () => {
    const r = promedioPorEtapa([
      ev('a', 'solicitado', '2026-10-01T10:00:00Z'),
      ev('a', 'conductor_asignado', '2026-10-01T10:10:00Z'),
      ev('b', 'solicitado', '2026-10-01T11:00:00Z'),
      ev('b', 'conductor_asignado', '2026-10-01T11:20:00Z'),
    ]);
    expect(r).toEqual([{ desde: 'solicitado', hasta: 'conductor_asignado', minutos: 15, muestras: 2 }]);
  });

  it('ignora saltos que no son hitos adyacentes y cancelaciones', () => {
    const r = promedioPorEtapa([
      ev('a', 'solicitado', '2026-10-01T10:00:00Z'),
      ev('a', 'en_camino_recogida', '2026-10-01T10:30:00Z'),
      ev('b', 'solicitado', '2026-10-01T10:00:00Z'),
      ev('b', 'cancelado', '2026-10-01T10:05:00Z'),
    ]);
    expect(r).toEqual([]);
  });
});

describe('evaluarConfianza (umbrales de la HU15)', () => {
  it('alerta solo en banda baja', () => {
    expect(evaluarConfianza(0.39)).toMatchObject({ banda: 'baja', alerta: true });
    expect(evaluarConfianza(0.4)).toMatchObject({ banda: 'media', alerta: false });
    expect(evaluarConfianza(0.75)).toMatchObject({ banda: 'alta', alerta: false });
  });
  it('sin valor o fuera de rango no alerta', () => {
    expect(evaluarConfianza(null)).toEqual({ confianza: null, banda: null, alerta: false });
    expect(evaluarConfianza(1.5)).toMatchObject({ banda: null, alerta: false });
  });
});

describe('utilidades', () => {
  it('normaliza la paginación y limita a 100', () => {
    expect(normalizarPaginacion(undefined, undefined)).toEqual({ page: 1, limit: 20 });
    expect(normalizarPaginacion(3, 500)).toEqual({ page: 3, limit: 100 });
    expect(normalizarPaginacion(0, 0)).toEqual({ page: 1, limit: 20 });
  });
  it('resuelve el rango: 30 días por omisión y hasta incluye el día completo', () => {
    const ahora = new Date('2026-10-30T12:00:00Z');
    const r = resolverRango(undefined, undefined, ahora);
    expect(r.hasta).toEqual(ahora);
    expect(r.hasta.getTime() - r.desde.getTime()).toBe(30 * 86_400_000);
    expect(resolverRango('2026-10-01', '2026-10-02', ahora).hasta.toISOString()).toBe('2026-10-02T23:59:59.999Z');
  });
  it('clasifica conductores y enmascara documentos', () => {
    expect(clasificarConductor('aprobado')).toBe('activo');
    expect(clasificarConductor('verificado')).toBe('activo');
    expect(clasificarConductor('pendiente')).toBe('pendiente');
    expect(clasificarConductor('sin_registrar')).toBe('otro');
    expect(clasificarConductor(null)).toBe('otro');
    expect(enmascarar('1053123456')).toBe('***3456');
    expect(enmascarar('12')).toBe('****');
    expect(enmascarar(null)).toBeNull();
  });
  it('ordena alertas: altas primero, luego la más reciente', () => {
    const base = { motivo: '', servicioId: null, conductorId: null, destino: 'detalle_servicio' as const };
    const a: AlertaDto = { ...base, tipo: 'ia_baja_confianza', severidad: 'media', detectadaAt: '2026-10-02T00:00:00Z' };
    const b: AlertaDto = { ...base, tipo: 'reporte_escalado', severidad: 'alta', detectadaAt: '2026-10-01T00:00:00Z' };
    const c: AlertaDto = { ...base, tipo: 'ia_baja_confianza', severidad: 'media', detectadaAt: '2026-10-03T00:00:00Z' };
    expect(ordenarAlertas([a, b, c])).toEqual([b, c, a]);
  });
});

describe('CORS', () => {
  it('descarta vacíos y comodines', () => {
    expect(origenesPermitidos(' http://localhost:5173/ , * ,, https://panel.x.co ')).toEqual([
      'http://localhost:5173',
      'https://panel.x.co',
    ]);
    expect(origenesPermitidos(undefined)).toEqual([]);
  });
});

describe('AdminDashboardController rutas y protección', () => {
  const proto = AdminDashboardController.prototype as unknown as Record<string, () => unknown>;
  const metodos = Object.getOwnPropertyNames(proto).filter((n) => n !== 'constructor');

  it('las rutas de mutación son solo PATCH/POST controlados y el resto son GET', () => {
    expect(metodos.length).toBeGreaterThan(0);
    const metodosPatch = ['actualizarEstadoConductor', 'actualizarEstadoCliente', 'gestionarDevolucion', 'aprobarCuentaBancaria', 'rechazarCuentaBancaria'];
    const metodosPost = ['dispersarNominaConductor', 'dispersarLiquidacionLavaderos'];
    for (const nombre of metodos) {
      const metodoHttp = Reflect.getMetadata(METHOD_METADATA, proto[nombre]!);
      if (metodosPatch.includes(nombre)) {
        expect(metodoHttp, nombre).toBe(RequestMethod.PATCH);
      } else if (metodosPost.includes(nombre)) {
        expect(metodoHttp, nombre).toBe(RequestMethod.POST);
      } else {
        expect(metodoHttp, nombre).toBe(RequestMethod.GET);
      }
    }
  });

  it('el controlador usa AdministradorGuard', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AdminDashboardController)).toContain(AdministradorGuard);
  });

  it('las rutas de mutación financiera y operativa aplican ThrottlerGuard', () => {
    const metodosConThrottle = [
      'aprobarCuentaBancaria',
      'rechazarCuentaBancaria',
      'dispersarNominaConductor',
      'dispersarLiquidacionLavaderos',
      'gestionarDevolucion',
    ];
    for (const nombre of metodosConThrottle) {
      const guards = Reflect.getMetadata(GUARDS_METADATA, proto[nombre]!) || [];
      expect(guards, nombre).toContain(ThrottlerGuard);
    }
  });
});

