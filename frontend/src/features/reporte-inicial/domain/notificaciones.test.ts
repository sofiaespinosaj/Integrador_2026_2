import { describe, expect, it } from 'vitest';
import { agregarNueva, contarNoLeidas, leerNotificacion, leerNotificaciones, marcarLeidaEnLista, rutaPermitida, type NotificacionReporte } from './notificaciones';

// HU15 · D13 · RH15-81 — Las notificaciones del reporte guardadas en la base (tabla de la migración E): llegan por la API (camelCase) y en tiempo real
// (fila de la tabla, snake_case). Se leen con desconfianza: lo raro se descarta y la ruta solo puede ser una pantalla del reporte.
const api = {
  id: 'n1',
  servicioId: 's1',
  tipo: 'reporte_enviado',
  titulo: 'Tienes un reporte por revisar',
  texto: 'Tu conductor te envió el reporte del estado inicial de tu vehículo. Revísalo y responde.',
  ruta: '/servicios/s1/reporte',
  leida: false,
  creadaAt: '2026-10-18T10:00:00.000Z',
};
const fila = {
  id: 'n2',
  servicio_id: 's9',
  tipo: 'reporte_no_aceptado',
  titulo: 'El cliente no aceptó el reporte',
  texto: 'El cliente no estuvo de acuerdo con el reporte. Revisa lo que marcó y ajústalo.',
  ruta: '/reporte-inicial/s9',
  leida_at: null,
  created_at: '2026-10-18T11:00:00.000Z',
};

describe('leerNotificacion', () => {
  it('lee la forma de la API', () => {
    expect(leerNotificacion(api)).toEqual(api);
  });

  it('lee la fila que llega en tiempo real (snake_case) y leida_at → leida', () => {
    expect(leerNotificacion(fila)).toEqual({
      id: 'n2',
      servicioId: 's9',
      tipo: 'reporte_no_aceptado',
      titulo: 'El cliente no aceptó el reporte',
      texto: 'El cliente no estuvo de acuerdo con el reporte. Revisa lo que marcó y ajústalo.',
      ruta: '/reporte-inicial/s9',
      leida: false,
      creadaAt: '2026-10-18T11:00:00.000Z',
    });
    expect(leerNotificacion({ ...fila, leida_at: '2026-10-18T12:00:00Z' })?.leida).toBe(true);
  });

  it('también lee la de «el cliente aceptó el reporte»', () => {
    expect(leerNotificacion({ ...fila, tipo: 'reporte_aceptado', titulo: 'El cliente aceptó el reporte' })?.tipo).toBe('reporte_aceptado');
  });

  it('descarta lo raro: sin id, tipo desconocido, textos vacíos o una ruta que no es del reporte', () => {
    for (const malo of [null, 5, 'x', { ...api, id: '' }, { ...api, tipo: 'otro' }, { ...api, titulo: '' }, { ...api, ruta: 'https://malo.test' }, { ...api, ruta: '/perfil' }]) {
      expect(leerNotificacion(malo), JSON.stringify(malo)).toBeNull();
    }
  });
});

describe('rutaPermitida', () => {
  it('solo las dos pantallas del reporte', () => {
    expect(rutaPermitida('/servicios/s1/reporte')).toBe(true);
    expect(rutaPermitida('/reporte-inicial/6f1c2a3b-0000-4000-8000-000000000001')).toBe(true);
    expect(rutaPermitida('/servicios/a%2Fb/reporte')).toBe(true);
    for (const malo of ['', '/', '/servicios//reporte', '/servicios/s1/chat', '/reporte-inicial/s1/otra', 'reporte-inicial/s1', '//evil.test/x', 5]) expect(rutaPermitida(malo as never), String(malo)).toBe(false);
  });
});

describe('leerNotificaciones', () => {
  it('lee una lista, descarta lo inválido y una respuesta que no es lista da []', () => {
    expect(leerNotificaciones([api, { tipo: 'x' }, fila]).map((n) => n.id)).toEqual(['n1', 'n2']);
    expect(leerNotificaciones(null)).toEqual([]);
    expect(leerNotificaciones({ algo: 1 })).toEqual([]);
  });
});

describe('agregarNueva, marcarLeidaEnLista y contarNoLeidas', () => {
  const a = leerNotificacion(api) as NotificacionReporte;
  const b = leerNotificacion(fila) as NotificacionReporte;

  it('una nueva va primero y no se duplica', () => {
    expect(agregarNueva([a], b).map((n) => n.id)).toEqual(['n2', 'n1']);
    expect(agregarNueva([b, a], b).map((n) => n.id)).toEqual(['n2', 'n1']);
  });

  it('marcar leída NO la quita de la lista: solo cambia «leida»', () => {
    const lista = marcarLeidaEnLista([b, a], 'n1');
    expect(lista.map((n) => [n.id, n.leida])).toEqual([
      ['n2', false],
      ['n1', true],
    ]);
  });

  it('la campana cuenta solo las no leídas', () => {
    expect(contarNoLeidas([a, b])).toBe(2);
    expect(contarNoLeidas(marcarLeidaEnLista([a, b], 'n2'))).toBe(1);
    expect(contarNoLeidas([])).toBe(0);
  });
});
