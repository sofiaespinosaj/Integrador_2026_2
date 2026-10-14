import { describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import {
  BOUNDING_BOX_MANIZALES,
  MENSAJE_FUERA_DE_COBERTURA,
  estaEnZonaCoberturaManizales,
  validarCoberturaManizales,
} from './cobertura-manizales.js';

describe('HU14 — Cobertura Manizales (Backend Domain)', () => {
  describe('Puntos válidos dentro de la zona de Manizales', () => {
    it('reconoce el centro de Manizales (Plaza de Bolívar)', () => {
      // 5.0680, -75.5170
      expect(estaEnZonaCoberturaManizales(5.068, -75.517)).toBe(true);
      expect(() => validarCoberturaManizales(5.068, -75.517)).not.toThrow();
    });

    it('reconoce la zona de El Cable / Av. Santander', () => {
      // 5.0560, -75.4890
      expect(estaEnZonaCoberturaManizales(5.056, -75.489)).toBe(true);
    });

    it('reconoce el sector de Chipre', () => {
      // 5.0740, -75.5280
      expect(estaEnZonaCoberturaManizales(5.074, -75.528)).toBe(true);
    });

    it('reconoce el sector de Milán / Cerro de Oro', () => {
      // 5.0520, -75.4780
      expect(estaEnZonaCoberturaManizales(5.052, -75.478)).toBe(true);
    });

    it('reconoce el sector de La Enea', () => {
      // 5.0350, -75.4520
      expect(estaEnZonaCoberturaManizales(5.035, -75.452)).toBe(true);
    });

    it('reconoce Ciudadela del Norte / Samaria', () => {
      // 5.0920, -75.4980
      expect(estaEnZonaCoberturaManizales(5.092, -75.498)).toBe(true);
    });

    it('reconoce la Terminal de Transportes / Los Cámbulos', () => {
      // 5.0420, -75.5080
      expect(estaEnZonaCoberturaManizales(5.042, -75.508)).toBe(true);
    });
  });

  describe('Puntos fuera de la zona de cobertura', () => {
    it('rechaza Pereira', () => {
      expect(estaEnZonaCoberturaManizales(4.8133, -75.6961)).toBe(false);
      expect(() => validarCoberturaManizales(4.8133, -75.6961)).toThrow(
        new BadRequestException(MENSAJE_FUERA_DE_COBERTURA),
      );
    });

    it('rechaza Chinchiná', () => {
      expect(estaEnZonaCoberturaManizales(4.981, -75.604)).toBe(false);
    });

    it('rechaza Bogotá', () => {
      expect(estaEnZonaCoberturaManizales(4.6097, -74.0817)).toBe(false);
    });

    it('rechaza Medellín', () => {
      expect(estaEnZonaCoberturaManizales(6.2442, -75.5812)).toBe(false);
    });

    it('rechaza coordenadas en el océano o extremas', () => {
      expect(estaEnZonaCoberturaManizales(0, 0)).toBe(false);
      expect(estaEnZonaCoberturaManizales(90, 180)).toBe(false);
    });

    it('rechaza valores no numéricos o no finitos', () => {
      expect(estaEnZonaCoberturaManizales(NaN, -75.517)).toBe(false);
      expect(estaEnZonaCoberturaManizales(5.068, Infinity)).toBe(false);
      // @ts-expect-error tipo inválido
      expect(estaEnZonaCoberturaManizales(null, undefined)).toBe(false);
    });
  });

  describe('Bounding Box', () => {
    it('define límites geográficos coherentes con Manizales', () => {
      expect(BOUNDING_BOX_MANIZALES.minLat).toBeLessThan(BOUNDING_BOX_MANIZALES.maxLat);
      expect(BOUNDING_BOX_MANIZALES.minLon).toBeLessThan(BOUNDING_BOX_MANIZALES.maxLon);
      expect(BOUNDING_BOX_MANIZALES.minLat).toBeCloseTo(5.0, 1);
      expect(BOUNDING_BOX_MANIZALES.minLon).toBeCloseTo(-75.56, 1);
    });
  });
});
