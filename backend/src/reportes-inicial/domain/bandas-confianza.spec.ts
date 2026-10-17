import {
  BANDAS,
  PROVISIONALES,
  TEXTO_BANDA,
  UMBRAL_ALTA,
  UMBRAL_BAJA,
  bandaDeConfianza,
} from './bandas-confianza.js';

// HU15 · T04 · RH15-17. La «confianza» de un modelo de lenguaje NO está calibrada: se muestra en BANDAS (nunca como porcentaje) y los
// umbrales viven en un solo archivo, marcados como provisionales hasta calibrar con la prueba comparativa.
describe('umbrales', () => {
  it('son 0,4 y 0,75 y siguen siendo provisionales', () => {
    expect(UMBRAL_BAJA).toBe(0.4);
    expect(UMBRAL_ALTA).toBe(0.75);
    expect(PROVISIONALES).toBe(true);
  });
});

describe('bandaDeConfianza · bordes', () => {
  it.each([
    [0, 'baja'],
    [0.01, 'baja'],
    [0.39, 'baja'],
    [0.3999999, 'baja'],
    [0.4, 'media'], // el umbral inferior ya es «media»
    [0.5, 'media'],
    [0.74, 'media'],
    [0.7499999, 'media'],
    [0.75, 'alta'], // el umbral superior ya es «alta»
    [0.9, 'alta'],
    [1, 'alta'],
  ])('%s → %s', (confianza, esperada) => {
    expect(bandaDeConfianza(confianza)).toBe(esperada);
  });

  it.each([
    ['negativa', -0.01],
    ['mayor que 1', 1.01],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
  ])('un valor inválido (%s) no tiene banda', (_caso, v) => {
    expect(bandaDeConfianza(v)).toBeNull();
  });

  it.each([null, undefined, '0.8', true, {}, []])('un valor que no es número (%j) no tiene banda', (v) => {
    expect(bandaDeConfianza(v as unknown as number)).toBeNull();
  });
});

describe('textos de las bandas', () => {
  it('hay exactamente tres, en español, y ninguna muestra un porcentaje', () => {
    expect([...BANDAS]).toEqual(['baja', 'media', 'alta']);
    for (const banda of BANDAS) {
      expect(TEXTO_BANDA[banda]).toMatch(/^Confianza (baja|media|alta)$/);
      expect(TEXTO_BANDA[banda]).not.toMatch(/%|\d/);
    }
  });
});
