import { describe, expect, it } from 'vitest';
import { NOMBRES_ESTADO } from '@/features/servicios/domain/estados';
import { pasoServicio, progresoServicio, SECUENCIA_ACTIVA } from './progreso';

// Orden real del flujo, escrito a mano: protege contra un cambio de orden en `estados.ts`.
const ORDEN = [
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
];

describe('SECUENCIA_ACTIVA', () => {
  it('son los 10 estados activos, en el orden del flujo', () => {
    expect(SECUENCIA_ACTIVA).toEqual(ORDEN);
    expect(SECUENCIA_ACTIVA).toHaveLength(10);
  });

  it('no incluye cancelado ni servicio_finalizado y cubre los 12 estados conocidos', () => {
    expect(SECUENCIA_ACTIVA).not.toContain('cancelado');
    expect(SECUENCIA_ACTIVA).not.toContain('servicio_finalizado');
    expect(Object.keys(NOMBRES_ESTADO)).toHaveLength(12);
  });
});

describe('progresoServicio', () => {
  it.each(ORDEN.map((estado, i) => [estado, i] as const))('%s está en la posición %i', (estado, i) => {
    expect(progresoServicio(estado)).toEqual({
      fraccion: i / 10,
      paso: i + 1,
      total: 10,
      texto: `Paso ${i + 1} de 10`,
    });
    expect(pasoServicio(estado)).toBe(`Paso ${i + 1} de 10`);
  });

  it('solicitado es 0 % y vehiculo_entregado 90 %', () => {
    expect(progresoServicio('solicitado')?.fraccion).toBe(0);
    expect(progresoServicio('vehiculo_entregado')?.fraccion).toBe(0.9);
  });

  it.each(['cancelado', 'servicio_finalizado', 'estado_nuevo', ''])('%j no tiene barra', (estado) => {
    expect(progresoServicio(estado)).toBeNull();
    expect(pasoServicio(estado)).toBeNull();
  });
});
