import { describe, expect, it } from 'vitest';
import {
  TEXTO_SIN_HALLAZGOS,
  TEXTO_SIN_HALLAZGOS_FOTO,
  TEXTO_SIN_DANOS_FOTO_CLIENTE,
  TEXTO_ZONAS_APROXIMADAS,
  hayHallazgosDeIa,
  esBajaConfianza,
  estaRevisado,
  etiquetaDeFoto,
  etiquetaFoto,
  etiquetaAccesibleHallazgo,
  etiquetaEstadoHallazgo,
  hallazgosDeFoto,
  numerarHallazgos,
  tituloHallazgo,
  ubicacionDeHallazgo,
} from './hallazgos';
import type { HallazgoVista } from './tipos';

// HU15 · T34 · RH15-63, RH15-65, RH15-68. Los textos de cada hallazgo y la numeración que une la zona dibujada en la foto con su fila en la lista
// (la lista es la ALTERNATIVA en texto para quien no ve el dibujo). Puro, en español, sin NaN/undefined/null.
const FEO = /NaN|undefined|null|\[object/;
const h = (cambios: Partial<HallazgoVista> = {}): HallazgoVista => ({
  id: 'h1',
  fotoId: 'f1',
  tipo: 'rayon',
  etiquetaTipo: 'Rayón',
  origen: 'ia',
  estado: 'propuesto',
  noCoincide: false,
  ...cambios,
});

describe('numerarHallazgos y hallazgosDeFoto', () => {
  const lista = [h({ id: 'a', fotoId: 'f1' }), h({ id: 'b', fotoId: 'f2' }), h({ id: 'c', fotoId: 'f1' })];

  it('numera desde 1 en el orden recibido (el mismo número en la foto y en la lista)', () => {
    expect(numerarHallazgos(lista).map((x) => [x.numero, x.hallazgo.id])).toEqual([
      [1, 'a'],
      [2, 'b'],
      [3, 'c'],
    ]);
  });

  it('los de una foto conservan su número global', () => {
    expect(hallazgosDeFoto(numerarHallazgos(lista), 'f1').map((x) => x.numero)).toEqual([1, 3]);
    expect(hallazgosDeFoto(numerarHallazgos(lista), 'otra')).toEqual([]);
  });

  it('una lista vacía da vacío', () => {
    expect(numerarHallazgos([])).toEqual([]);
  });
});

describe('etiquetaEstadoHallazgo', () => {
  it.each([
    ['propuesto', 'ia', 'Por revisar'],
    ['propuesto', 'conductor', 'Por revisar'],
    ['confirmado', 'ia', 'Confirmado'],
    ['descartado', 'ia', 'Descartado'],
    ['agregado_a_mano', 'conductor', 'Agregado a mano'],
    ['agregado_a_mano', 'cliente', 'Agregado por el cliente'],
  ])('%s (%s) → «%s»', (estado, origen, texto) => {
    expect(etiquetaEstadoHallazgo(estado, origen)).toBe(texto);
  });

  it.each([undefined, null, '', 'raro', 3, 'constructor'])('un estado raro (%j) cae en un texto neutro', (estado) => {
    const t = etiquetaEstadoHallazgo(estado);
    expect(t).toBe('Sin estado');
    expect(t).not.toMatch(FEO);
  });
});

describe('estaRevisado', () => {
  it('confirmado o descartado = el conductor ya lo contestó (la fila se ve apagada)', () => {
    expect(estaRevisado({ estado: 'confirmado' } as never)).toBe(true);
    expect(estaRevisado({ estado: 'descartado' } as never)).toBe(true);
  });

  it('propuesto (pendiente) o agregado a mano (no se contesta) no cuentan como revisados', () => {
    expect(estaRevisado({ estado: 'propuesto' } as never)).toBe(false);
    expect(estaRevisado({ estado: 'agregado_a_mano' } as never)).toBe(false);
    expect(estaRevisado({ estado: 'raro' } as never)).toBe(false);
  });
});

describe('esBajaConfianza', () => {
  it('solo la banda «baja» lo es (los hallazgos del conductor y del cliente no tienen banda)', () => {
    expect(esBajaConfianza(h({ banda: 'baja' }))).toBe(true);
    expect(esBajaConfianza(h({ banda: 'media' }))).toBe(false);
    expect(esBajaConfianza(h({ banda: 'alta' }))).toBe(false);
    expect(esBajaConfianza(h())).toBe(false);
  });
});

describe('tituloHallazgo', () => {
  it('«número. tipo»', () => {
    expect(tituloHallazgo(h(), 2)).toBe('2. Rayón');
  });

  it('con una etiqueta rara usa «Otro daño»', () => {
    expect(tituloHallazgo(h({ etiquetaTipo: '' }), 1)).toBe('1. Otro daño');
  });
});

describe('la foto de cada hallazgo (frente, trasera…)', () => {
  it('etiquetaDeFoto busca el nombre de la foto y, si no está, no inventa nada', () => {
    const fotos = [{ fotoId: 'f1', angulo: 'frontal', etiqueta: 'Frente' }, { fotoId: 'f2', angulo: 'trasera', etiqueta: 'Trasera' }];
    expect(etiquetaDeFoto(fotos, 'f2')).toBe('Trasera');
    expect(etiquetaDeFoto(fotos, 'otra')).toBeNull();
    expect(etiquetaDeFoto(undefined, 'f1')).toBeNull();
    expect(etiquetaDeFoto([{ fotoId: 'f1', angulo: 'x', etiqueta: '  ' }], 'f1')).toBeNull();
  });

  it('el título dice en qué foto está: «número. tipo · foto»', () => {
    expect(tituloHallazgo(h(), 2, 'Frente')).toBe('2. Rayón · Frente');
    expect(tituloHallazgo(h(), 2, null)).toBe('2. Rayón');
    expect(tituloHallazgo(h(), 2, undefined)).toBe('2. Rayón');
    expect(tituloHallazgo(h(), 2, '   ')).toBe('2. Rayón');
  });

  it('la etiqueta accesible EMPIEZA por ese mismo título visible', () => {
    const e = etiquetaAccesibleHallazgo(h(), 1, 'Trasera');
    expect(e.startsWith('1. Rayón · Trasera.')).toBe(true);
    expect(etiquetaAccesibleHallazgo(h(), 1).startsWith('1. Rayón.')).toBe(true);
  });
});

describe('ubicacionDeHallazgo: alternativa en texto de la zona (RH15-68)', () => {
  it('con zona válida: «Zona aproximada: …»', () => {
    expect(ubicacionDeHallazgo(h({ zona: { x: 0.05, y: 0.05, ancho: 0.1, alto: 0.1 } }))).toBe('Zona aproximada: arriba a la izquierda');
  });

  it('sin zona o con una zona inválida: «Sin zona marcada»', () => {
    expect(ubicacionDeHallazgo(h())).toBe('Sin zona marcada');
    expect(ubicacionDeHallazgo(h({ zona: { x: 2, y: 0, ancho: 1, alto: 1 } }))).toBe('Sin zona marcada');
  });
});

describe('etiquetaAccesibleHallazgo', () => {
  it('EMPIEZA por el texto visible de la fila («número. tipo») y sigue con la zona, la confianza y el estado', () => {
    const e = etiquetaAccesibleHallazgo(h({ zona: { x: 0.05, y: 0.45, ancho: 0.1, alto: 0.1 }, banda: 'baja', textoBanda: 'Confianza baja' }), 1);
    expect(e).toBe('1. Rayón. Zona aproximada: a la izquierda. Confianza baja. Por revisar.');
    expect(e.startsWith(tituloHallazgo(h(), 1))).toBe(true);
  });

  it('sin banda no habla de confianza', () => {
    expect(etiquetaAccesibleHallazgo(h({ origen: 'conductor', estado: 'agregado_a_mano' }), 3)).toBe('3. Rayón. Sin zona marcada. Agregado a mano.');
  });

  it('con «no coincide» del cliente lo dice', () => {
    expect(etiquetaAccesibleHallazgo(h({ estado: 'confirmado', noCoincide: true }), 2)).toBe('2. Rayón. Sin zona marcada. Confirmado. El cliente marcó que no coincide.');
  });

  it('nunca muestra NaN, undefined ni null, ni con datos raros', () => {
    for (const raro of [{ etiquetaTipo: undefined }, { estado: undefined }, { banda: undefined, zona: undefined }, { textoBanda: 'null' }]) {
      expect(etiquetaAccesibleHallazgo(h(raro as never), 1)).not.toMatch(FEO);
    }
  });
});

describe('aviso de zonas aproximadas al inicio del reporte', () => {
  it('dice que la marca puede no coincidir con el daño y que se lea la descripción del hallazgo', () => {
    expect(TEXTO_ZONAS_APROXIMADAS).toBe(
      'Las zonas marcadas por la IA son aproximadas y pueden no coincidir exactamente con el daño: indican en qué parte de la foto está. Para saber qué es y dónde, lee la descripción de cada hallazgo.',
    );
  });

  it('se muestra solo si hay algún hallazgo propuesto por la IA (no en un reporte hecho a mano)', () => {
    const h = (origen: string) => ({ origen }) as never;
    expect(hayHallazgosDeIa([h('conductor'), h('ia')])).toBe(true);
    expect(hayHallazgosDeIa([h('conductor'), h('cliente')])).toBe(false);
    expect(hayHallazgosDeIa([])).toBe(false);
    expect(hayHallazgosDeIa(undefined as never)).toBe(false);
  });
});

describe('TEXTO_SIN_DANOS_FOTO_CLIENTE', () => {
  it('al cliente se le dice que su conductor no encontró daños en esa foto', () => {
    expect(TEXTO_SIN_DANOS_FOTO_CLIENTE).toBe('Tu conductor no encontró daños en esta foto.');
  });
});

describe('TEXTO_SIN_HALLAZGOS_FOTO', () => {
  it('debajo de una foto sin hallazgos se dice eso, no que el reporte entero está vacío', () => {
    expect(TEXTO_SIN_HALLAZGOS_FOTO).toBe('Sin hallazgos en esta foto.');
  });
});

describe('TEXTO_SIN_HALLAZGOS', () => {
  it('es un texto claro en español', () => {
    expect(TEXTO_SIN_HALLAZGOS).toBe('No hay daños registrados en este reporte.');
  });
});

describe('etiquetaFoto: lo que anuncia el lector de pantalla para una foto con zonas', () => {
  it('EMPIEZA por el nombre visible de la foto y dice cuántos hallazgos tiene marcados', () => {
    expect(etiquetaFoto('Frente', 0)).toBe('Frente. Sin hallazgos marcados. Los detalles están en la lista de hallazgos.');
    expect(etiquetaFoto('Frente', 1)).toBe('Frente. 1 hallazgo marcado. Los detalles están en la lista de hallazgos.');
    expect(etiquetaFoto('Capó', 3)).toBe('Capó. 3 hallazgos marcados. Los detalles están en la lista de hallazgos.');
  });

  it('con datos raros no muestra NaN, undefined ni null', () => {
    for (const [nombre, n] of [[undefined, 2], ['', 1], [null, 0], ['Frente', Number.NaN], ['Frente', -3]] as const) {
      expect(etiquetaFoto(nombre as never, n)).not.toMatch(FEO);
    }
    expect(etiquetaFoto(undefined as never, 1).startsWith('Foto. ')).toBe(true);
  });
});
