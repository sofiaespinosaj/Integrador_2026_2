import { PLANTILLA_ANGULOS } from '../../inspecciones/domain/plantilla-angulos.js';
import { TAMANO_LOTE, construirLotes } from './lotes.js';

// HU15 · T07 · RH15-06. Las fotos confirmadas se agrupan en lotes de a 5 en el orden de la plantilla. El agrupamiento es DETERMINISTA: el
// mismo conjunto de fotos da siempre los mismos lotes en el mismo orden, y así un reintento puede retomar «desde el lote N»
// (`lotes_completados`) sin repetir ni saltarse fotos.
const foto = (angulo: string, n = 1) => ({ fotoId: `id-${angulo}-${n}`, angulo });
const dePlantilla = (cuantas: number) => PLANTILLA_ANGULOS.slice(0, cuantas).map((a) => foto(a.id));
const tamanos = (fotos: readonly unknown[]) => construirLotes(fotos as { fotoId: string; angulo: string }[]).map((l) => l.fotos.length);

describe('tamaño del lote', () => {
  it('es 5', () => {
    expect(TAMANO_LOTE).toBe(5);
  });
});

describe('construirLotes · cuántos lotes salen', () => {
  it.each([
    [0, []],
    [1, [1]],
    [4, [4]],
    [5, [5]],
    [6, [5, 1]],
    [10, [5, 5]],
    [11, [5, 5, 1]],
    [13, [5, 5, 3]],
  ])('%s fotos → lotes de %j', (cuantas, esperado) => {
    expect(tamanos(dePlantilla(cuantas))).toEqual(esperado);
  });

  it('las 13 fotos de la plantilla completa: exterior, ruedas y tablero, interior', () => {
    const lotes = construirLotes(dePlantilla(13));
    expect(lotes.map((l) => l.fotos.map((f) => f.angulo))).toEqual([
      ['frontal', 'trasera', 'lateral_izquierdo', 'lateral_derecho', 'capo'],
      ['rueda_delantera_izquierda', 'rueda_delantera_derecha', 'rueda_trasera_izquierda', 'rueda_trasera_derecha', 'tablero'],
      ['asientos', 'baul', 'habitaculo'],
    ]);
  });
});

describe('construirLotes · orden y determinismo', () => {
  it('ordena por la plantilla sin importar el orden en que llegan', () => {
    const revueltas = [...dePlantilla(8)].reverse();
    const lotes = construirLotes(revueltas);
    expect(lotes.flatMap((l) => l.fotos.map((f) => f.angulo))).toEqual(PLANTILLA_ANGULOS.slice(0, 8).map((a) => a.id));
  });

  it('el mismo conjunto en otro orden da EXACTAMENTE los mismos lotes (reintento seguro)', () => {
    const base = dePlantilla(13);
    const otraVez = [...base].sort((a, b) => b.angulo.localeCompare(a.angulo));
    expect(construirLotes(otraVez)).toEqual(construirLotes(base));
  });

  it('un ángulo que no está en la plantilla va al final, ordenado por su identificador', () => {
    const lotes = construirLotes([foto('zeta_extra'), foto('capo'), foto('alfa_extra'), foto('frontal')]);
    expect(lotes[0]?.fotos.map((f) => f.angulo)).toEqual(['frontal', 'capo', 'alfa_extra', 'zeta_extra']);
  });

  it('no modifica el arreglo que recibe', () => {
    const entrada = [...dePlantilla(7)].reverse();
    const copia = entrada.map((f) => ({ ...f }));
    construirLotes(entrada);
    expect(entrada).toEqual(copia);
  });
});

describe('construirLotes · índices y alias', () => {
  it('los lotes se numeran desde 0 en orden', () => {
    expect(construirLotes(dePlantilla(13)).map((l) => l.indice)).toEqual([0, 1, 2]);
  });

  it('los alias reinician en cada lote (F1, F2…) y el modelo nunca ve ids reales', () => {
    const lotes = construirLotes(dePlantilla(13));
    expect(lotes[0]?.fotos.map((f) => f.alias)).toEqual(['F1', 'F2', 'F3', 'F4', 'F5']);
    expect(lotes[2]?.fotos.map((f) => f.alias)).toEqual(['F1', 'F2', 'F3']);
    for (const lote of lotes) for (const f of lote.fotos) expect(f.alias).toMatch(/^F[1-5]$/);
  });

  it('cada foto conserva su identificador real y su ángulo', () => {
    const lotes = construirLotes([foto('frontal', 7), foto('capo', 9)]);
    expect(lotes[0]?.fotos).toEqual([
      { alias: 'F1', fotoId: 'id-frontal-7', angulo: 'frontal' },
      { alias: 'F2', fotoId: 'id-capo-9', angulo: 'capo' },
    ]);
  });

  it('un tamaño de lote personalizado se respeta', () => {
    expect(construirLotes(dePlantilla(7), 3).map((l) => l.fotos.length)).toEqual([3, 3, 1]);
  });

  it('un tamaño que no es un entero positivo es un error de programación', () => {
    for (const t of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => construirLotes(dePlantilla(3), t)).toThrow();
    }
  });
});
