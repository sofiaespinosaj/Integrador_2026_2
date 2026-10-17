import { describe, expect, it } from 'vitest';
import { notificacionesCliente, notificacionesConductor } from './notificaciones';
import type { AvisoDelConductor, PendienteDelCliente } from './tipos';

// HU15 — Las notificaciones del reporte en el apartado «Notificaciones»: al CLIENTE cuando su conductor le envía el reporte, y al CONDUCTOR cuando el cliente NO lo
// acepta. Salen de lo que el servidor ya calcula (pendientes del cliente y avisos del conductor): no hay tabla nueva ni se lee el reloj del teléfono.
const pendiente = (extra: Partial<PendienteDelCliente> = {}): PendienteDelCliente => ({
  servicioId: 'serv-1',
  reporteId: 'rep-1',
  version: 1,
  enviadoAt: '2026-10-17T10:00:00.000Z',
  sinRespuesta: false,
  ...extra,
});
const aviso = (extra: Partial<AvisoDelConductor> = {}): AvisoDelConductor => ({
  servicioId: 'serv-9',
  reporteId: 'rep-9',
  version: 2,
  estado: 'con_discrepancia',
  conCorrecciones: false,
  respondidoAt: '2026-10-17T11:00:00.000Z',
  escalado: false,
  ...extra,
});

describe('notificacionesCliente', () => {
  it('un reporte enviado y sin responder es una notificación que abre la pantalla del reporte', () => {
    expect(notificacionesCliente([pendiente()])).toEqual([
      {
        id: 'reporte-rep-1-v1',
        servicioId: 'serv-1',
        titulo: 'Tienes un reporte por revisar',
        texto: 'Tu conductor te envió el reporte del estado inicial de tu vehículo. Revísalo y responde.',
        ruta: '/servicios/serv-1/reporte',
      },
    ]);
  });

  it('si ya pasó el plazo sin respuesta, el texto lo recuerda', () => {
    expect(notificacionesCliente([pendiente({ sinRespuesta: true })])[0]!.texto).toBe('Tu conductor sigue esperando que revises el reporte del estado inicial de tu vehículo.');
  });

  it('el id del servicio va codificado en la ruta y una lista vacía o rara no da notificaciones', () => {
    expect(notificacionesCliente([pendiente({ servicioId: 'a/b' })])[0]!.ruta).toBe('/servicios/a%2Fb/reporte');
    expect(notificacionesCliente([])).toEqual([]);
    expect(notificacionesCliente(undefined as never)).toEqual([]);
  });
});

describe('notificacionesConductor', () => {
  it('cuando el cliente NO acepta, la notificación abre el reporte del conductor', () => {
    expect(notificacionesConductor([aviso()])).toEqual([
      {
        id: 'respuesta-rep-9-v2',
        servicioId: 'serv-9',
        titulo: 'El cliente no aceptó el reporte',
        texto: 'El cliente no estuvo de acuerdo con el reporte. Revisa lo que marcó y ajústalo.',
        ruta: '/reporte-inicial/serv-9',
      },
    ]);
  });

  it('si ya escaló a administración (tercer rechazo), lo dice', () => {
    expect(notificacionesConductor([aviso({ escalado: true })])[0]!.texto).toBe('El cliente no estuvo de acuerdo otra vez y el reporte pasó a administración. Revisa lo que marcó.');
  });

  it('un reporte ACEPTADO no es una notificación de rechazo (no se muestra aquí)', () => {
    expect(notificacionesConductor([aviso({ estado: 'aceptado' }), aviso({ reporteId: 'rep-10' })]).map((n) => n.id)).toEqual(['respuesta-rep-10-v2']);
    expect(notificacionesConductor(undefined as never)).toEqual([]);
  });
});
