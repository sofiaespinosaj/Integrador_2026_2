import { describe, expect, it } from 'vitest';
import type { LavaderoSalida, TipoLavadoLavadero } from '../domain/lavadero';
import {
  LAVADEROS_FALLBACK,
  TIPOS_LAVADERO_FALLBACK,
  formatearDuracionMinutos,
} from '../domain/catalogo';

describe('Catálogo de Lavaderos Aliados (HU37)', () => {
  it('contiene exactamente los 3 lavaderos aliados en Manizales para el catálogo', () => {
    expect(LAVADEROS_FALLBACK).toHaveLength(3);
    const nombres = LAVADEROS_FALLBACK.map((l) => l.nombre);
    expect(nombres).toContain('AutoSpa Palogrande');
    expect(nombres).toContain('EcoWash La Sultana');
    expect(nombres).toContain('Centro de Estética Automotriz San Jorge');
  });

  it('cada lavadero aliado tiene dirección física, horarios y foto de referencia', () => {
    for (const lavadero of LAVADEROS_FALLBACK) {
      expect(lavadero.direccion).toBeTruthy();
      expect(lavadero.horarios).toBeTruthy();
      expect(lavadero.fotoUrl).toMatch(/^https:\/\//);
      // CA-1: No se manejan calificaciones
      expect((lavadero as any).calificacion).toBeUndefined();
    }
  });

  it('cada lavadero aliado tiene sus paquetes específicos con precio y duración estimada', () => {
    for (const lavadero of LAVADEROS_FALLBACK) {
      const paquetes = TIPOS_LAVADERO_FALLBACK[lavadero.id];
      expect(paquetes).toBeDefined();
      expect(paquetes.length).toBeGreaterThanOrEqual(2);
      for (const paquete of paquetes) {
        expect(paquete.nombre).toBeTruthy();
        expect(paquete.descripcion).toBeTruthy();
        expect(paquete.precioBase).toBeGreaterThan(0);
        expect(paquete.duracionMinutos).toBeGreaterThan(0);
        expect(paquete.lavaderoId).toBe(lavadero.id);
      }
    }
  });
});
