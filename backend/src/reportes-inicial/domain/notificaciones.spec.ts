import { notificacionAceptado, notificacionNoAceptado, notificacionReporteEnviado } from './notificaciones.js';

// HU15 · D13 · RH15-81 — Los textos de las notificaciones del reporte son FIJOS (sin datos personales) y llevan la ruta de la app a la que abren.
describe('notificacionReporteEnviado (al cliente)', () => {
  it('tipo, texto y la ruta de la pantalla del reporte del cliente', () => {
    expect(notificacionReporteEnviado('serv-1')).toEqual({
      tipo: 'reporte_enviado',
      titulo: 'Tienes un reporte por revisar',
      texto: 'Tu conductor te envió el reporte del estado inicial de tu vehículo. Revísalo y responde.',
      ruta: '/servicios/serv-1/reporte',
    });
  });

  it('el id va codificado en la ruta (y la ruta cumple el CHECK de la migración E)', () => {
    expect(notificacionReporteEnviado('a/b c').ruta).toBe('/servicios/a%2Fb%20c/reporte');
    expect(notificacionReporteEnviado('6f1c2a3b-0000-4000-8000-000000000001').ruta).toMatch(/^\/[A-Za-z0-9/_%-]+$/);
  });
});

describe('notificacionNoAceptado (al conductor)', () => {
  it('cuando el cliente no acepta: tipo, texto y la ruta del reporte del conductor', () => {
    expect(notificacionNoAceptado('serv-9', false)).toEqual({
      tipo: 'reporte_no_aceptado',
      titulo: 'El cliente no aceptó el reporte',
      texto: 'El cliente no estuvo de acuerdo con el reporte. Revisa lo que marcó y ajústalo.',
      ruta: '/reporte-inicial/serv-9',
    });
  });

  it('al tercer rechazo dice que pasó a administración', () => {
    expect(notificacionNoAceptado('serv-9', true).texto).toBe('El cliente no estuvo de acuerdo otra vez y el reporte pasó a administración. Revisa lo que marcó.');
  });

  it('los textos caben en los CHECK de la tabla (título ≤ 120, texto ≤ 300)', () => {
    for (const n of [notificacionReporteEnviado('x'), notificacionNoAceptado('x', false), notificacionNoAceptado('x', true), notificacionAceptado('x', false), notificacionAceptado('x', true)]) {
      expect(n.titulo.length).toBeLessThanOrEqual(120);
      expect(n.texto.length).toBeLessThanOrEqual(300);
    }
  });
});

describe('notificacionAceptado (al conductor)', () => {
  it('cuando el cliente acepta: tipo, texto y la ruta del reporte del conductor', () => {
    expect(notificacionAceptado('serv-9', false)).toEqual({
      tipo: 'reporte_aceptado',
      titulo: 'El cliente aceptó el reporte',
      texto: 'El cliente aceptó el reporte del estado inicial. Ya puedes llevar el vehículo al lavadero.',
      ruta: '/reporte-inicial/serv-9',
    });
  });

  it('si aceptó con correcciones, lo dice', () => {
    expect(notificacionAceptado('serv-9', true).texto).toBe('El cliente aceptó el reporte con algunas correcciones. Revísalas; ya puedes llevar el vehículo al lavadero.');
  });
});
