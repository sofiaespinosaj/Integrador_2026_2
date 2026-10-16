import { ETIQUETAS_TIPO_DANO, TIPOS_DANO, esTipoDano, etiquetaTipoDano } from './tipos-dano.js';

// HU15 · T04 · RH15-13. El enum de tipos de daño es CERRADO: cualquier otro valor se descarta (validador de la salida del modelo).
describe('tipos de daño', () => {
  it('son los cinco del criterio de la HU y en este orden', () => {
    expect([...TIPOS_DANO]).toEqual(['rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura']);
  });

  it('todos tienen etiqueta en español, no vacía y sin guiones bajos', () => {
    for (const tipo of TIPOS_DANO) {
      const etiqueta = etiquetaTipoDano(tipo);
      expect(etiqueta, tipo).toBeTruthy();
      expect(etiqueta).not.toMatch(/_/);
    }
    expect(Object.keys(ETIQUETAS_TIPO_DANO)).toHaveLength(TIPOS_DANO.length);
  });
});

describe('esTipoDano', () => {
  it.each(['rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura'])('acepta %s', (t) => {
    expect(esTipoDano(t)).toBe(true);
  });

  it.each([
    ['otro', 'incendio'],
    ['mayúsculas', 'RAYON'],
    ['con espacios', ' rayon '],
    ['con tilde', 'rayón'],
    ['vacío', ''],
    ['propiedades del prototipo', 'toString'],
    ['__proto__', '__proto__'],
    ['constructor', 'constructor'],
  ])('rechaza %s', (_caso, t) => {
    expect(esTipoDano(t)).toBe(false);
  });

  it.each([null, undefined, 3, true, {}, []])('rechaza un valor que no es texto: %j', (v) => {
    expect(esTipoDano(v)).toBe(false);
  });

  it('etiquetaTipoDano de un valor ajeno devuelve undefined (nunca "undefined" como texto)', () => {
    expect(etiquetaTipoDano('toString')).toBeUndefined();
    expect(etiquetaTipoDano('incendio')).toBeUndefined();
  });
});
