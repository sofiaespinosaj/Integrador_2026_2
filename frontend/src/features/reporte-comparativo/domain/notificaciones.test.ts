import { describe, expect, it } from 'vitest';
import { leerNotificacion, leerNotificaciones, rutaPermitida } from '@/features/reporte-inicial/domain/notificaciones';

// HU19 · T58 · RH19-44 — La bandeja de notificaciones de HU15 (la campana y la pantalla de avisos) acepta los cuatro tipos nuevos del reporte comparativo, con SUS rutas y nada más. Se
// siguen leyendo con desconfianza: un tipo o una ruta que no es del reporte se descarta. (Los tipos y rutas de HU15 siguen igual: lo prueba su propio archivo de pruebas.)
const base = { id: 'n1', servicioId: 's1', titulo: 'Título', texto: 'Texto', leida: false, creadaAt: '2026-10-26T10:00:00.000Z' };
const nuevas = [
  { tipo: 'comparativo_confirmado', ruta: '/servicios/s1/reporte-final' },
  { tipo: 'comparativo_validado', ruta: '/reporte-comparativo/s1' },
  { tipo: 'comparativo_desacuerdo', ruta: '/reporte-comparativo/s1' },
  { tipo: 'comparativo_resuelto', ruta: '/servicios/s1/reporte-final' },
  { tipo: 'comparativo_resuelto', ruta: '/reporte-comparativo/s1' },
];

describe('tipos y rutas nuevas', () => {
  it.each(nuevas)('acepta «$tipo» con la ruta $ruta', ({ tipo, ruta }) => {
    expect(leerNotificacion({ ...base, tipo, ruta })).toEqual({ ...base, tipo, ruta });
  });

  it('llega igual por tiempo real (fila de la tabla, snake_case)', () => {
    const fila = { id: 'n2', servicio_id: 's9', tipo: 'comparativo_validado', titulo: 'T', texto: 'X', ruta: '/reporte-comparativo/s9', leida_at: null, created_at: '2026-10-26T11:00:00.000Z' };
    expect(leerNotificacion(fila)).toMatchObject({ id: 'n2', servicioId: 's9', tipo: 'comparativo_validado', leida: false });
  });

  it('las rutas nuevas con el id codificado también valen; las que se salen del patrón, no', () => {
    expect(rutaPermitida('/servicios/a%2Fb/reporte-final')).toBe(true);
    expect(rutaPermitida('/reporte-comparativo/6f1c2a3b-0000-4000-8000-000000000001')).toBe(true);
    for (const mala of ['/servicios/s1/reporte-final/x', '/servicios//reporte-final', '/reporte-comparativo', '/reporte-comparativo/s1/otra', '//evil.test/reporte-final', 'https://malo.test/reporte-comparativo/s1', '/servicios/s1/chat']) {
      expect(rutaPermitida(mala), mala).toBe(false);
    }
  });

  it('un tipo nuevo con una ruta que no es del reporte, o un tipo inventado, se descarta', () => {
    expect(leerNotificacion({ ...base, tipo: 'comparativo_validado', ruta: '/perfil' })).toBeNull();
    expect(leerNotificacion({ ...base, tipo: 'comparativo_inventado', ruta: '/reporte-comparativo/s1' })).toBeNull();
  });

  it('los de HU15 siguen entrando y mezclados con los nuevos se conservan todos', () => {
    const lista = leerNotificaciones([
      { ...base, id: 'a', tipo: 'reporte_enviado', ruta: '/servicios/s1/reporte' },
      { ...base, id: 'b', tipo: 'comparativo_confirmado', ruta: '/servicios/s1/reporte-final' },
      { ...base, id: 'c', tipo: 'reporte_aceptado', ruta: '/reporte-inicial/s1' },
      { ...base, id: 'd', tipo: 'comparativo_desacuerdo', ruta: '/reporte-comparativo/s1' },
    ]);
    expect(lista.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});
