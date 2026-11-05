import { describe, expect, it } from 'vitest';
import {
  calcularLiquidacion,
  PORCENTAJE_ADMIN_TENTATIVO,
  PORCENTAJE_CONDUCTOR_TENTATIVO,
  PORCENTAJE_LAVADERO_TENTATIVO,
} from './liquidacion.js';

describe('calcularLiquidacion (HU22 - Porcentajes Tentativos)', () => {
  it('la suma de porcentajes tentativos debe ser exactamente 100%', () => {
    expect(
      PORCENTAJE_ADMIN_TENTATIVO +
        PORCENTAJE_LAVADERO_TENTATIVO +
        PORCENTAJE_CONDUCTOR_TENTATIVO,
    ).toBe(100);
  });

  it('calcula correctamente para una tarifa estándar de $32.000 COP', () => {
    const res = calcularLiquidacion(32000);

    expect(res.montoTotal).toBe(32000);
    expect(res.porcentajeAdmin).toBe(35);
    expect(res.porcentajeLavadero).toBe(40);
    expect(res.porcentajeConductor).toBe(25);

    expect(res.comisionAdmin).toBe(11200); // 32000 * 0.35
    expect(res.montoLavadero).toBe(12800);  // 32000 * 0.40
    expect(res.montoConductor).toBe(8000);  // 32000 * 0.25

    expect(res.comisionAdmin + res.montoLavadero + res.montoConductor).toBe(32000);
  });

  it('calcula correctamente para una tarifa de $45.000 COP', () => {
    const res = calcularLiquidacion(45000);

    expect(res.comisionAdmin).toBe(15750); // 45000 * 0.35
    expect(res.montoLavadero).toBe(18000);  // 45000 * 0.40
    expect(res.montoConductor).toBe(11250); // 45000 * 0.25
    expect(res.comisionAdmin + res.montoLavadero + res.montoConductor).toBe(45000);
  });

  it('no descuadra centavos con números impares o con decimales', () => {
    const res = calcularLiquidacion(33333.33);
    const suma = res.comisionAdmin + res.montoLavadero + res.montoConductor;
    expect(Math.abs(suma - 33333.33)).toBeLessThan(0.01);
  });

  it('maneja valores 0 o negativos de forma segura', () => {
    const res = calcularLiquidacion(0);
    expect(res.montoTotal).toBe(0);
    expect(res.comisionAdmin).toBe(0);
    expect(res.montoLavadero).toBe(0);
    expect(res.montoConductor).toBe(0);
  });
});

