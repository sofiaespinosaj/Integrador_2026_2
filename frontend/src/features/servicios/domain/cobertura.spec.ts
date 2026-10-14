import { describe, expect, it } from 'vitest';
import {
  BOUNDING_BOX_MANIZALES,
  MENSAJE_FUERA_DE_COBERTURA,
  estaEnZonaCoberturaManizales,
} from './cobertura';

describe('HU14 — Cobertura Manizales (Frontend Domain)', () => {
  it('tiene el mensaje reglamentario exacto', () => {
    expect(MENSAJE_FUERA_DE_COBERTURA).toBe('Lo sentimos, por el momento no tenemos cobertura en esta zona');
  });

  it('tiene un bounding box coherente para Manizales', () => {
    expect(BOUNDING_BOX_MANIZALES.minLat).toBeLessThan(BOUNDING_BOX_MANIZALES.maxLat);
    expect(BOUNDING_BOX_MANIZALES.minLon).toBeLessThan(BOUNDING_BOX_MANIZALES.maxLon);
  });

  describe('Puntos dentro de Manizales', () => {
    it('valida el centro (Plaza de Bolívar)', () => {
      expect(estaEnZonaCoberturaManizales(5.068, -75.517)).toBe(true);
    });

    it('valida El Cable', () => {
      expect(estaEnZonaCoberturaManizales(5.056, -75.489)).toBe(true);
    });

    it('valida Chipre', () => {
      expect(estaEnZonaCoberturaManizales(5.074, -75.528)).toBe(true);
    });

    it('valida La Enea', () => {
      expect(estaEnZonaCoberturaManizales(5.035, -75.452)).toBe(true);
    });
  });

  describe('Puntos fuera de Manizales', () => {
    it('rechaza Pereira', () => {
      expect(estaEnZonaCoberturaManizales(4.8133, -75.6961)).toBe(false);
    });

    it('rechaza Chinchiná', () => {
      expect(estaEnZonaCoberturaManizales(4.981, -75.604)).toBe(false);
    });

    it('rechaza Bogotá', () => {
      expect(estaEnZonaCoberturaManizales(4.6097, -74.0817)).toBe(false);
    });

    it('rechaza coordenadas no válidas', () => {
      expect(estaEnZonaCoberturaManizales(NaN, -75.517)).toBe(false);
      // @ts-expect-error tipo inválido
      expect(estaEnZonaCoberturaManizales(null, undefined)).toBe(false);
    });
  });
});
