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

describe('etiquetaEstadoServicio (HU21)', () => {
  it('solicitado + pendiente → «Pendiente de pago» (sin conductor)', () => {
    expect(etiquetaEstadoServicio('solicitado', 'pendiente')).toEqual({ texto: 'Pendiente de pago', esPendientePago: true });
  });

  it('solicitado + fallido → «Pago no aprobado» (sigue pendiente de pago)', () => {
    expect(etiquetaEstadoServicio('solicitado', 'fallido')).toEqual({ texto: 'Pago no aprobado', esPendientePago: true });
  });

  it('solicitado + pagado → «Servicio confirmado · Buscando conductor»', () => {
    expect(etiquetaEstadoServicio('solicitado', 'pagado')).toEqual({
      texto: 'Servicio confirmado · Buscando conductor',
      esPendientePago: false,
    });
  });

  it('fuera de «solicitado» manda el estado del servicio, aunque el pago diga otra cosa', () => {
    expect(etiquetaEstadoServicio('en_lavadero', 'pagado').texto).toBe('En el lavadero');
    // Un servicio cancelado con el pago pendiente o fallido no se muestra como «pendiente de pago».
    expect(etiquetaEstadoServicio('cancelado', 'pendiente')).toEqual({ texto: 'Cancelado', esPendientePago: false });
    expect(etiquetaEstadoServicio('cancelado', 'fallido')).toEqual({ texto: 'Cancelado', esPendientePago: false });
  });

  it('sin estado de pago (servicio antiguo) muestra el nombre del estado', () => {
    expect(etiquetaEstadoServicio('solicitado').texto).toBe('Solicitado');
  });
});
