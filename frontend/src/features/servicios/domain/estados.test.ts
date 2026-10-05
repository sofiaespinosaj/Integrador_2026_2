import { describe, expect, it } from 'vitest';
import { esEstadoActivo, nombreEstado, NOMBRES_ESTADO } from './estados';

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
