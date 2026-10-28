import { describe, expect, it } from 'vitest';
import { esEstadoActivo, etiquetaEstadoServicio, nombreEstado, NOMBRES_ESTADO } from './estados';

// Los 12 valores del enum `estado_servicio` de la base.
const ESTADOS = [
  'solicitado',
  'conductor_asignado',
  'en_camino_recogida',
  'inspeccion_inicial',
  'en_camino_lavadero',
  'en_lavadero',
  'lavado_en_proceso',
  'lavado_terminado',
  'en_camino_regreso',
  'vehiculo_entregado',
  'servicio_finalizado',
  'cancelado',
];

describe('nombreEstado', () => {
  it('nombra en español los 12 estados, sin texto técnico', () => {
    expect(Object.keys(NOMBRES_ESTADO).sort()).toEqual([...ESTADOS].sort());
    for (const estado of ESTADOS) {
      const nombre = nombreEstado(estado);
      expect(nombre.length).toBeGreaterThan(3);
      expect(nombre).not.toContain('_');
      expect(nombre).toBe(nombre.trim());
    }
  });

  it('los dos estados que importan en esta fase', () => {
    expect(nombreEstado('solicitado')).toBe('Solicitado');
    expect(nombreEstado('cancelado')).toBe('Cancelado');
  });

  it('un estado desconocido se muestra tal cual', () => {
    expect(nombreEstado('estado_nuevo')).toBe('estado_nuevo');
  });
});

describe('esEstadoActivo', () => {
  it('todos están activos salvo finalizado y cancelado (los 10 de la base)', () => {
    const activos = ESTADOS.filter(esEstadoActivo);
    expect(activos).toHaveLength(10);
    expect(esEstadoActivo('servicio_finalizado')).toBe(false);
    expect(esEstadoActivo('cancelado')).toBe(false);
    expect(esEstadoActivo('solicitado')).toBe(true);
  });
});

describe('etiquetaEstadoServicio', () => {
  it('devuelve "Pendiente de pago" en ámbar cuando solicitado y pago pendiente', () => {
    const visual = etiquetaEstadoServicio('solicitado', 'pendiente');
    expect(visual.texto).toBe('Pendiente de pago');
    expect(visual.color).toBe('#D97706');
    expect(visual.esPendientePago).toBe(true);
  });

  it('devuelve "Pago fallido" en rojo cuando el pago es fallido', () => {
    const visual = etiquetaEstadoServicio('solicitado', 'fallido');
    expect(visual.texto).toBe('Pago fallido');
    expect(visual.color).toBe('#DC2626');
    expect(visual.esPendientePago).toBe(false);
  });

  it('devuelve el nombre normal del estado cuando está pagado', () => {
    const visual = etiquetaEstadoServicio('solicitado', 'pagado');
    expect(visual.texto).toBe('Solicitado');
    expect(visual.color).toBe('#059669');
    expect(visual.esPendientePago).toBe(false);
  });

  it('respeta otros estados del servicio cuando ya avanzó', () => {
    const visual = etiquetaEstadoServicio('en_lavadero', 'pagado');
    expect(visual.texto).toBe('En el lavadero');
    expect(visual.esPendientePago).toBe(false);
  });
});
