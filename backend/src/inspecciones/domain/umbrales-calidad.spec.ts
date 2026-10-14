import { LIMITES_ARCHIVO, LIMITES_INSPECCION, UMBRALES_CALIDAD, UMBRALES_PROVISIONALES } from './umbrales-calidad.js';

// HU13 · RF-17. Los umbrales viven en UN solo archivo, congelados, y están marcados como provisionales hasta la calibración
// con las fotos de la titular (entrega 3).
describe('umbrales de calidad (HU13)', () => {
  it('están marcados como provisionales hasta calibrar', () => {
    expect(UMBRALES_PROVISIONALES).toBe(true);
  });

  it('están congelados: nadie los cambia en caliente', () => {
    expect(Object.isFrozen(UMBRALES_CALIDAD)).toBe(true);
    expect(Object.isFrozen(LIMITES_ARCHIVO)).toBe(true);
    expect(Object.isFrozen(LIMITES_INSPECCION)).toBe(true);
  });

  it('son números finitos y positivos', () => {
    for (const [nombre, valor] of Object.entries({ ...UMBRALES_CALIDAD, ...LIMITES_ARCHIVO, ...LIMITES_INSPECCION })) {
      expect(Number.isFinite(valor), nombre).toBe(true);
      expect(valor, nombre).toBeGreaterThan(0);
    }
  });

  it('valores provisionales acordados en el diseño', () => {
    expect(UMBRALES_CALIDAD).toEqual({
      tamanoTrabajo: 1024,
      tesela: 64,
      percentilNitidez: 95,
      nitidezMin: 60,
      luminanciaOscura: 20,
      maxOscuros: 0.4,
      luminanciaClara: 235,
      maxClaros: 0.25,
      ladoLargoAdvertencia: 1280,
      ladoLargoMinimo: 800,
      ratioOrientacion: 1.1,
      sinDetalleMax: 1,
    });
  });

  it('son coherentes entre sí', () => {
    expect(UMBRALES_CALIDAD.percentilNitidez).toBeLessThanOrEqual(100);
    expect(UMBRALES_CALIDAD.maxOscuros).toBeLessThan(1);
    expect(UMBRALES_CALIDAD.maxClaros).toBeLessThan(1);
    expect(UMBRALES_CALIDAD.luminanciaOscura).toBeLessThan(UMBRALES_CALIDAD.luminanciaClara);
    expect(UMBRALES_CALIDAD.luminanciaClara).toBeLessThanOrEqual(255);
    expect(UMBRALES_CALIDAD.ladoLargoMinimo).toBeLessThan(UMBRALES_CALIDAD.ladoLargoAdvertencia);
    expect(UMBRALES_CALIDAD.ratioOrientacion).toBeGreaterThan(1);
    expect(UMBRALES_CALIDAD.tesela).toBeLessThan(UMBRALES_CALIDAD.tamanoTrabajo);
    expect(UMBRALES_CALIDAD.sinDetalleMax).toBeLessThan(UMBRALES_CALIDAD.nitidezMin);
  });

  it('límites del archivo: 5 MB, 12 MP, 6000 px por lado, 160 MB de decodificación', () => {
    expect(LIMITES_ARCHIVO).toEqual({
      maxBytes: 5 * 1024 * 1024,
      maxMegapixeles: 12,
      maxLado: 6000,
      maxMemoriaMB: 160,
    });
  });

  it('límites de la inspección: 8 intentos por ángulo, 20 subidas por minuto, URL de 180 s', () => {
    expect(LIMITES_INSPECCION).toEqual({
      maxIntentosPorAngulo: 8,
      subidasPorMinuto: 20,
      vigenciaUrlSegundos: 180,
    });
  });
});
