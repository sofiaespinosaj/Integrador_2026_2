import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { CELDAS_IA, celdaDelPunto, zonaDeCelda } from '../src/reportes-inicial/domain/celdas.js';
import {
  baseDelVeredicto,
  CRITERIO,
  ErrorComparativa,
  MARGEN_BORDE,
  carpetaDentroDelRepo,
  configuracionDe,
  contieneCentro,
  costoUsd,
  decidir,
  desglosePorFoto,
  evaluarCaso,
  grupoDe,
  informeModelo,
  iou,
  leerCasos,
  lineasDeDesglose,
  leerEtiquetas,
  recomendar,
  rechazarCarpetaDelRepo,
  resumir,
  ubicacionDelCentro,
  resumirPorGrupo,
  resumenDiagnostico,
  validarManifiesto,
  zonaDeArreglo,
  type Hallazgo,
  type LoteMedido,
  type Manifiesto,
} from './comparar-detectores-hu15.mjs';

// HU15 · T28 · RH15-76. Todo con DATOS SINTÉTICOS escritos por código: ni fotos reales, ni red, ni proveedor.
const RAIZ = resolve(import.meta.dirname, '..', '..');
const banda = (c: number) => (c < 0.4 ? 'baja' : c < 0.75 ? 'media' : 'alta');
const zona = (x: number, y: number, ancho: number, alto: number) => ({ x, y, ancho, alto });

describe('la carpeta de fotos reales NO puede estar dentro del repositorio', () => {
  it('dentro del repo, en la raíz del repo o en una subcarpeta → se rechaza', () => {
    expect(carpetaDentroDelRepo(RAIZ, RAIZ)).toBe(true);
    expect(carpetaDentroDelRepo(join(RAIZ, 'fotos'), RAIZ)).toBe(true);
    expect(carpetaDentroDelRepo(join(RAIZ, 'backend', 'scripts', '..', 'fotos'), RAIZ)).toBe(true);
    expect(() => rechazarCarpetaDelRepo(join(RAIZ, 'fotos-de-prueba'), RAIZ)).toThrow(/dentro del repositorio/);
    expect(() => rechazarCarpetaDelRepo(RAIZ, RAIZ)).toThrow(ErrorComparativa);
  });

  it('fuera del repo → se acepta (una carpeta hermana con el mismo prefijo de nombre NO cuenta como dentro)', () => {
    expect(carpetaDentroDelRepo(resolve(RAIZ, '..', 'fotos'), RAIZ)).toBe(false);
    expect(carpetaDentroDelRepo(`${RAIZ}-otro`, RAIZ)).toBe(false);
    expect(() => rechazarCarpetaDelRepo(join(tmpdir(), 'comparativa-hu15-inexistente'), RAIZ)).not.toThrow();
  });

  it('una ruta con «..» que vuelve a entrar al repo se rechaza', () => {
    expect(carpetaDentroDelRepo(join(RAIZ, '..', RAIZ.split(/[\\/]/).pop() as string, 'x'), RAIZ)).toBe(true);
  });
});

describe('validarManifiesto (verdad.json de un carro)', () => {
  const bueno = (): Manifiesto => ({
    dano: true,
    fotos: [
      { archivo: 'frontal.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.1, 0.1, 0.2, 0.2] }] },
      { archivo: 'trasera.jpg', angulo: 'trasera', danos: [] },
    ],
  });
  const cambiar = (f: (m: Manifiesto) => void) => {
    const m = bueno();
    f(m);
    return m;
  };

  it('uno bueno pasa, y uno sin daños con todas las listas vacías también', () => {
    expect(validarManifiesto(bueno(), 'c1')).toBeTruthy();
    expect(validarManifiesto({ dano: false, fotos: [{ archivo: 'a.JPG', angulo: 'frontal', danos: [] }] }, 'c2')).toBeTruthy();
  });

  it('ignora las claves que no conoce (por ejemplo «nota» en un daño, en una foto o en el carro) y la nota no cambia nada', () => {
    const con = { ...bueno(), nota: 'revisado a mano', comentario: 'x' } as unknown as Manifiesto;
    (con.fotos[0] as unknown as Record<string, unknown>).nota = 'foto revisada';
    (con.fotos[0]!.danos[0] as unknown as Record<string, unknown>).nota = 'añadido tras corrida';
    const validado = validarManifiesto(con, 'c1');
    expect(validado.fotos[0]!.danos[0]).toMatchObject({ tipo: 'rayon', nota: 'añadido tras corrida' });
    // el daño con nota se evalúa igual que sin ella
    const sinNota = bueno();
    const hallazgo: Hallazgo = { fotoId: 'frontal.jpg', tipo: 'rayon', zona: zonaDeCelda('top-left'), confianza: 0.9, celda: 'top-left' };
    expect(evaluarCaso({ caso: con, hallazgos: [hallazgo] })).toEqual(evaluarCaso({ caso: sinNota, hallazgos: [hallazgo] }));
  });

  it('«grupo» es opcional: sin él es «ajuste»; solo «ajuste» o «examen»', () => {
    expect(grupoDe(validarManifiesto(bueno(), 'c1'))).toBe('ajuste');
    for (const grupo of ['ajuste', 'examen'] as const) expect(grupoDe(validarManifiesto({ ...bueno(), grupo }, 'c1'))).toBe(grupo);
    for (const malo of ['prueba', 'EXAMEN', '', 5, null, true, ['examen']]) expect(() => validarManifiesto({ ...bueno(), grupo: malo }, 'c1'), JSON.stringify(malo)).toThrow(ErrorComparativa);
  });

  it.each([
    ['no es un objeto', null],
    ['dano no es booleano', { dano: 'si', fotos: [] }],
    ['sin fotos', { dano: false, fotos: [] }],
    ['archivo con ruta', cambiar((m) => { m.fotos[0]!.archivo = '../frontal.jpg'; })],
    ['archivo con barra', cambiar((m) => { m.fotos[0]!.archivo = 'a/frontal.jpg'; })],
    ['archivo que no es jpg', cambiar((m) => { m.fotos[0]!.archivo = 'frontal.png'; })],
    ['archivo repetido', cambiar((m) => { m.fotos[1]!.archivo = 'frontal.jpg'; })],
    ['sin ángulo', cambiar((m) => { m.fotos[0]!.angulo = ''; })],
    ['tipo fuera del enum', cambiar((m) => { m.fotos[0]!.danos[0]!.tipo = 'quemado'; })],
    ['zona fuera de la imagen', cambiar((m) => { m.fotos[0]!.danos[0]!.zona = [0.9, 0.1, 0.5, 0.2]; })],
    ['zona con ancho 0', cambiar((m) => { m.fotos[0]!.danos[0]!.zona = [0.1, 0.1, 0, 0.2]; })],
    ['zona con NaN', cambiar((m) => { m.fotos[0]!.danos[0]!.zona = [0.1, Number.NaN, 0.2, 0.2]; })],
    ['dano true sin daños marcados', cambiar((m) => { m.fotos[0]!.danos = []; })],
    ['dano false con daños marcados', cambiar((m) => { m.dano = false; })],
  ])('rechaza: %s', (_n, m) => {
    expect(() => validarManifiesto(m, 'c1')).toThrow(ErrorComparativa);
  });
});

describe('zonas: solapamiento y centro', () => {
  it('iou: idénticas 1, disjuntas 0, mitad de solape 1/3', () => {
    expect(iou(zona(0.1, 0.1, 0.2, 0.2), zona(0.1, 0.1, 0.2, 0.2))).toBeCloseTo(1, 10);
    expect(iou(zona(0, 0, 0.1, 0.1), zona(0.5, 0.5, 0.1, 0.1))).toBe(0);
    expect(iou(zona(0, 0, 0.2, 0.2), zona(0.1, 0, 0.2, 0.2))).toBeCloseTo(1 / 3, 10);
  });

  // Regla de «ubicado bien» (design.md §14): la zona del modelo debe contener el CENTRO de la caja de la verdad. Los bordes pertenecen a la celda siguiente.
  it('contieneCentro: el centro de la caja de la verdad dentro de la zona del modelo', () => {
    const real = zona(0.4, 0.4, 0.2, 0.2); // centro (0.5, 0.5)
    expect(contieneCentro(zona(0.3333, 0.3333, 0.3334, 0.3334), real)).toBe(true);
    expect(contieneCentro(zona(0, 0, 0.3333, 0.3333), real)).toBe(false);
    // la zona contiene solo una esquina del daño pero no su centro → no cuenta
    expect(contieneCentro(zona(0.55, 0.55, 0.4, 0.4), real)).toBe(false);
    // una zona pequeña que cae sobre el centro SÍ cuenta (la regla es la misma para una caja que para una celda)
    expect(contieneCentro(zona(0.49, 0.49, 0.02, 0.02), real)).toBe(true);
  });

  it('los bordes de las franjas pertenecen a la celda siguiente y el 1 cuenta en la última', () => {
    const centro = (x: number, y: number) => zona(x - 0.0001, y - 0.0001, 0.0002, 0.0002);
    expect(contieneCentro(zonaDeCelda('top-left'), centro(0.3333, 0.1))).toBe(false);
    expect(contieneCentro(zonaDeCelda('top'), centro(0.3333, 0.1))).toBe(true);
    expect(contieneCentro(zonaDeCelda('top'), centro(0.6667, 0.1))).toBe(false);
    expect(contieneCentro(zonaDeCelda('top-right'), centro(0.6667, 0.1))).toBe(true);
    expect(contieneCentro(zonaDeCelda('bottom-right'), centro(0.99995, 0.99995))).toBe(true);
  });

  it('coincide con celdaDelPunto del backend en toda la imagen (una sola regla en los dos lados)', () => {
    const puntos = [0, 0.0001, 0.1, 0.3332, 0.3333, 0.3334, 0.5, 0.6666, 0.6667, 0.6668, 0.9, 0.9999, 1];
    for (const px of puntos) {
      for (const py of puntos) {
        const real = zona(px, py, 0, 0);
        const porZona = CELDAS_IA.filter((c) => contieneCentro(zonaDeCelda(c), real));
        expect(porZona, `${px},${py}`).toEqual([celdaDelPunto(px, py)]);
      }
    }
  });

  it('zonaDeArreglo convierte [x, y, ancho, alto]', () => {
    expect(zonaDeArreglo([0.1, 0.2, 0.3, 0.4])).toEqual({ x: 0.1, y: 0.2, ancho: 0.3, alto: 0.4 });
  });
});

// Regla de borde (design.md §14): si el centro del daño queda a ≤ 0,02 de una línea de la cuadrícula (0,3333 o 0,6667), cuenta como bien ubicado CUALQUIERA de las dos celdas
// vecinas a esa línea (en cada eje en que esté cerca de una). La de siempre (la del centro) es «centro»; la otra, «borde».
describe('ubicacionDelCentro: la regla de borde', () => {
  const real = (cx: number, cy: number) => zona(cx, cy, 0, 0);
  const de = (celda: (typeof CELDAS_IA)[number], cx: number, cy: number) => ubicacionDelCentro(zonaDeCelda(celda), real(cx, cy));

  it('el margen es 0,02', () => {
    expect(MARGEN_BORDE).toBe(0.02);
  });

  it('lejos de las líneas solo cuenta la celda del centro (y es «centro»)', () => {
    expect(de('center', 0.5, 0.5)).toBe('centro');
    for (const otra of CELDAS_IA.filter((c) => c !== 'center')) expect(de(otra, 0.5, 0.5), otra).toBeNull();
  });

  it('cerca de la línea vertical 0,3333: la celda del centro es «centro» y la vecina al otro lado de la línea es «borde»', () => {
    // centro (0,34; 0,1): está en «top» (x ≥ 0,3333) y a 0,0067 de la línea
    expect(de('top', 0.34, 0.1)).toBe('centro');
    expect(de('top-left', 0.34, 0.1)).toBe('borde');
    expect(de('top-right', 0.34, 0.1)).toBeNull();
    // centro (0,33; 0,1): está en «top-left» y la vecina es «top»
    expect(de('top-left', 0.33, 0.1)).toBe('centro');
    expect(de('top', 0.33, 0.1)).toBe('borde');
  });

  it('cerca de la línea horizontal 0,6667 y de la 0,3333 en y', () => {
    expect(de('center', 0.5, 0.66)).toBe('centro');
    expect(de('bottom', 0.5, 0.66)).toBe('borde');
    expect(de('top', 0.5, 0.34)).toBe('borde');
    expect(de('center', 0.5, 0.34)).toBe('centro');
  });

  it('el límite es ≤ 0,02: a 0,02 de la línea cuenta; a 0,0201 ya no', () => {
    expect(de('top-left', 0.3533, 0.1)).toBe('borde');
    expect(de('top-left', 0.3534, 0.1)).toBeNull();
    expect(de('top-right', 0.6467, 0.1)).toBe('borde');
    expect(de('top-right', 0.6466, 0.1)).toBeNull();
    expect(de('center', 0.3133, 0.5)).toBe('borde');
    expect(de('center', 0.3132, 0.5)).toBeNull();
  });

  it('cerca de las dos líneas a la vez (una esquina de la cuadrícula) valen las cuatro celdas que se tocan', () => {
    const cuatro = ['top-left', 'top', 'left', 'center'] as const;
    for (const c of cuatro) expect(de(c, 0.34, 0.34), c).not.toBeNull();
    expect(de('center', 0.34, 0.34)).toBe('centro');
    for (const c of ['top-left', 'top', 'left'] as const) expect(de(c, 0.34, 0.34), c).toBe('borde');
    for (const c of CELDAS_IA.filter((x) => !(cuatro as readonly string[]).includes(x))) expect(de(c, 0.34, 0.34), c).toBeNull();
  });

  it('los bordes de la imagen (0 y 1) no son líneas de la cuadrícula: no abren ninguna celda vecina', () => {
    expect(de('top-left', 0.01, 0.01)).toBe('centro');
    expect(de('top', 0.01, 0.01)).toBeNull();
    expect(de('bottom-right', 0.99, 0.99)).toBe('centro');
    expect(de('bottom', 0.99, 0.99)).toBeNull();
  });

  it('el caso de app-02/frontal: centro (0,525; 0,330) está a 0,0033 de la línea y cuentan «top» y «center»', () => {
    // [0.2, 0.18, 0.65, 0.3] → centro (0,525; 0,33)
    const caja = zona(0.2, 0.18, 0.65, 0.3);
    expect(ubicacionDelCentro(zonaDeCelda('top'), caja)).toBe('centro');
    expect(ubicacionDelCentro(zonaDeCelda('center'), caja)).toBe('borde');
    expect(ubicacionDelCentro(zonaDeCelda('top-right'), caja)).toBeNull();
  });

  it('una zona que es una caja (otro modelo) se puntúa igual: ¿contiene el centro o el punto al otro lado de la línea?', () => {
    expect(ubicacionDelCentro(zona(0.3, 0.2, 0.0333, 0.1), real(0.34, 0.25))).toBe('borde');
    expect(ubicacionDelCentro(zona(0.3, 0.2, 0.1, 0.1), real(0.34, 0.25))).toBe('centro');
    expect(ubicacionDelCentro(zona(0.36, 0.2, 0.1, 0.1), real(0.34, 0.25))).toBeNull();
  });
});

describe('evaluarCaso', () => {
  const carroConDanos: Manifiesto = {
    dano: true,
    fotos: [
      { archivo: 'frontal.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.4, 0.4, 0.1, 0.1] }, { tipo: 'golpe', zona: [0.1, 0.1, 0.1, 0.1] }] },
      { archivo: 'capo.jpg', angulo: 'capo', danos: [{ tipo: 'abolladura', zona: [0.5, 0.5, 0.2, 0.2] }] },
    ],
  };
  const h = (fotoId: string, tipo: string, z: ReturnType<typeof zona> | null, confianza = 0.9, celda: string | null = null): Hallazgo => ({ fotoId, tipo, zona: z, confianza, celda });
  const evaluar = (hallazgos: Hallazgo[], caso: Manifiesto = carroConDanos) => evaluarCaso({ caso, hallazgos, bandaDe: banda });
  const enCelda = (celda: (typeof CELDAS_IA)[number], fotoId = 'frontal.jpg', tipo = 'rayon', confianza = 0.9) => h(fotoId, tipo, zonaDeCelda(celda), confianza, celda);

  it('detecta y ubica bien cuando el modelo señala el tipo en la foto y su celda contiene el CENTRO del daño', () => {
    // rayón marcado [0.4, 0.4, 0.1, 0.1] → centro (0.45, 0.45) → celda «center»
    const e = evaluar([enCelda('center')]);
    expect(e.danos[0]).toMatchObject({ foto: 'frontal.jpg', tipo: 'rayon', detectado: true, localizado: true });
    expect(e.danos[1]).toMatchObject({ tipo: 'golpe', detectado: false, localizado: false, iou: null });
  });

  it('detectado pero MAL ubicado: una celda VECINA no cuenta → detectado sí, ubicado no', () => {
    expect(evaluar([enCelda('top')]).danos[0]).toMatchObject({ detectado: true, localizado: false });
    expect(evaluar([enCelda('bottom-right')]).danos[0]).toMatchObject({ detectado: true, localizado: false });
  });

  it('un daño grande que ocupa varias celdas se puntúa solo por su centro', () => {
    const grande: Manifiesto = { dano: true, fotos: [{ archivo: 'trasera.jpg', angulo: 'trasera', danos: [{ tipo: 'abolladura', zona: [0.1, 0.2, 0.8, 0.6] }] }] };
    // centro (0.5, 0.5) → center, aunque la caja toque las 9 celdas
    expect(evaluar([enCelda('center', 'trasera.jpg', 'abolladura')], grande).danos[0]).toMatchObject({ detectado: true, localizado: true });
    expect(evaluar([enCelda('left', 'trasera.jpg', 'abolladura')], grande).danos[0]).toMatchObject({ detectado: true, localizado: false });
  });

  it('también se puntúa una zona dibujada como caja (otro modelo, otro formato): ¿contiene el centro?', () => {
    expect(evaluar([h('frontal.jpg', 'rayon', zona(0.44, 0.44, 0.02, 0.02))]).danos[0]).toMatchObject({ detectado: true, localizado: true });
    expect(evaluar([h('frontal.jpg', 'rayon', zona(0.8, 0.8, 0.1, 0.1))]).danos[0]).toMatchObject({ detectado: true, localizado: false });
  });

  it('un hallazgo sin zona detecta pero no ubica (y no tiene solapamiento)', () => {
    const e = evaluar([h('frontal.jpg', 'rayon', null)]);
    expect(e.danos[0]).toMatchObject({ detectado: true, localizado: false, iou: null });
  });

  it('el tipo equivocado o la foto equivocada NO cuentan como detectado', () => {
    expect(evaluar([enCelda('center', 'frontal.jpg', 'golpe')]).danos[0]!.detectado).toBe(false);
    expect(evaluar([enCelda('center', 'capo.jpg', 'rayon')]).danos[0]!.detectado).toBe(false);
  });

  it('regla de borde: una celda vecina a la línea cuenta como ubicada y se marca «borde»; la del centro, no', () => {
    // rayón marcado [0.4, 0.4, 0.1, 0.1]: centro (0,45; 0,45), lejos de las líneas
    const lejos = evaluar([enCelda('top')]);
    expect(lejos.danos[0]).toMatchObject({ detectado: true, localizado: false, borde: false });
    // daño con el centro a 0,0067 de la línea 0,3333 en x: [0.3, 0.4, 0.0734, 0.1] → centro (0,3367; 0,45)
    const cerca: Manifiesto = { dano: true, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.3, 0.4, 0.0734, 0.1] }] }] };
    const propia = evaluar([enCelda('center', 'a.jpg')], cerca);
    expect(propia.danos[0]).toMatchObject({ detectado: true, localizado: true, borde: false });
    const vecina = evaluar([enCelda('left', 'a.jpg')], cerca);
    expect(vecina.danos[0]).toMatchObject({ detectado: true, localizado: true, borde: true });
    expect(vecina.hallazgos![0]).toMatchObject({ pareja: true, borde: true });
    expect(evaluar([enCelda('right', 'a.jpg')], cerca).danos[0]).toMatchObject({ detectado: true, localizado: false, borde: false });
  });

  // EMPAREJAMIENTO. Antes se recorrían los daños de verdad.json en orden y cada uno se quedaba con el mejor hallazgo de su tipo que quedara libre: un daño sin lugar
  // podía «robarle» el hallazgo a otro que sí estaba bien ubicado. Ahora, por cada foto y tipo, se busca la ASIGNACIÓN que maximiza los emparejados bien ubicados
  // (primero los del centro y los de borde, luego más del centro, luego solapamiento), sin cambiar cuántos daños se detectan.
  describe('emparejamiento: la asignación que maximiza los bien ubicados', () => {
    it('app-02/capo: la abolladura «bottom» se empareja con la caja pequeña de esa celda, no con la grande que va primero', () => {
      const capo: Manifiesto = {
        dano: true,
        fotos: [{ archivo: 'capo.jpg', angulo: 'capo', danos: [{ tipo: 'abolladura', zona: [0.3, 0.3, 0.5, 0.55] }, { tipo: 'abolladura', zona: [0.37, 0.72, 0.14, 0.08] }] }],
      };
      const e = evaluar([enCelda('bottom', 'capo.jpg', 'abolladura', 0.4)], capo);
      // la caja grande (centro 0,55; 0,575 → center) queda perdida; la pequeña (centro 0,44; 0,76 → bottom) se detecta y ubica
      expect(e.danos[0]).toMatchObject({ detectado: false, localizado: false });
      expect(e.danos[1]).toMatchObject({ detectado: true, localizado: true, borde: false });
      expect(e.hallazgos![0]).toMatchObject({ pareja: true });
    });

    it('carro-07: el rayón «center» se empareja con el rayón del arco (por la regla de borde) y no con el de la puerta, que va antes', () => {
      const carro07: Manifiesto = {
        dano: true,
        fotos: [
          {
            archivo: 'foto1.jpg',
            angulo: 'lateral_derecho',
            danos: [{ tipo: 'abolladura', zona: [0.3, 0.3, 0.35, 0.38] }, { tipo: 'rayon', zona: [0.6, 0.15, 0.25, 0.4] }, { tipo: 'rayon', zona: [0.26, 0.5, 0.12, 0.06] }],
          },
        ],
      };
      const hallazgos = [enCelda('center', 'foto1.jpg', 'rayon', 0.85), enCelda('bottom', 'foto1.jpg', 'rayon', 0.8), enCelda('top', 'foto1.jpg', 'rayon', 0.7), enCelda('center', 'foto1.jpg', 'abolladura', 0.5)];
      const e = evaluar(hallazgos, carro07);
      expect(e.danos.map((d) => d.detectado)).toEqual([true, true, true]);
      expect(e.danos[0]).toMatchObject({ localizado: true, borde: false });
      // el rayón del arco (centro 0,32; 0,53: a 0,0133 de la línea) queda ubicado POR BORDE con el hallazgo «center»; el de la puerta, con otro hallazgo, sin ubicar
      expect(e.danos[2]).toMatchObject({ localizado: true, borde: true });
      expect(e.danos[1]).toMatchObject({ localizado: false });
      expect(e.hallazgos!.filter((x) => x.pareja)).toHaveLength(3);
      expect(e.noCoincidentes).toBe(1);
    });

    it('nunca cambia cuántos daños se detectan: son tantos como el menor entre daños y hallazgos del mismo tipo y foto', () => {
      let semilla = 12345;
      const azar = () => {
        semilla = (semilla * 1664525 + 1013904223) % 4294967296;
        return semilla / 4294967296;
      };
      const tipos = ['rayon', 'golpe'];
      for (let vuelta = 0; vuelta < 200; vuelta++) {
        const danos = Array.from({ length: 1 + Math.floor(azar() * 5) }, () => ({ tipo: tipos[Math.floor(azar() * 2)]!, zona: [azar() * 0.7, azar() * 0.7, 0.1, 0.1] as [number, number, number, number] }));
        const caso: Manifiesto = { dano: true, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos }] };
        const hs = Array.from({ length: Math.floor(azar() * 6) }, () => enCelda(CELDAS_IA[Math.floor(azar() * 9)]!, 'a.jpg', tipos[Math.floor(azar() * 2)]!));
        const e = evaluar(hs, caso);
        const esperado = tipos.reduce((suma, t) => suma + Math.min(danos.filter((d) => d.tipo === t).length, hs.filter((x) => x.tipo === t).length), 0);
        expect(e.danos.filter((d) => d.detectado).length).toBe(esperado);
        expect(e.hallazgos!.filter((x) => x.pareja).length).toBe(esperado);
      }
    });

    it('no depende del orden de los daños en verdad.json: el número de ubicados es el mismo con el orden invertido', () => {
      const zonas: Array<[number, number, number, number]> = [[0.3, 0.3, 0.5, 0.55], [0.37, 0.72, 0.14, 0.08], [0.05, 0.05, 0.1, 0.1]];
      const hs = [enCelda('bottom', 'a.jpg', 'abolladura'), enCelda('top-left', 'a.jpg', 'abolladura'), enCelda('center', 'a.jpg', 'abolladura')];
      const de = (orden: Array<[number, number, number, number]>) => {
        const caso: Manifiesto = { dano: true, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: orden.map((zona) => ({ tipo: 'abolladura', zona })) }] };
        return evaluar(hs, caso).danos.filter((d) => d.localizado).length;
      };
      expect(de(zonas)).toBe(3);
      expect(de([...zonas].reverse())).toBe(3);
    });

    it('prefiere dos ubicados (uno por borde) a uno solo del centro, y entre empates elige el del centro', () => {
      // dos rayones: A con centro en «center»; B con el centro a 0,01 de la línea 0,3333 (vale «left» o «center»). Dos hallazgos: «center» y «left».
      const caso: Manifiesto = {
        dano: true,
        fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.3, 0.4, 0.0434, 0.1] }, { tipo: 'rayon', zona: [0.5, 0.4, 0.1, 0.1] }] }],
      };
      // A: centro (0,3217; 0,45) → «left» (a 0,0116 de la línea → «center» por borde). B: centro (0,55; 0,45) → «center».
      const e = evaluar([enCelda('center', 'a.jpg', 'rayon'), enCelda('left', 'a.jpg', 'rayon')], caso);
      expect(e.danos.map((d) => d.localizado)).toEqual([true, true]);
      expect(e.danos[0]).toMatchObject({ borde: false }); // A con «left» (su celda)
      expect(e.danos[1]).toMatchObject({ borde: false }); // B con «center» (su celda)
    });

    it('un hallazgo de otra foto o de otro tipo nunca se usa, y el resultado es siempre el mismo con la misma entrada', () => {
      const caso: Manifiesto = { dano: true, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.4, 0.4, 0.1, 0.1] }] }, { archivo: 'b.jpg', angulo: 'capo', danos: [] }] };
      const hs = [enCelda('center', 'b.jpg', 'rayon'), enCelda('center', 'a.jpg', 'golpe'), enCelda('top', 'a.jpg', 'rayon')];
      const e1 = evaluar(hs, caso);
      expect(e1.hallazgos!.map((x) => x.pareja)).toEqual([false, false, true]);
      expect(evaluar(hs, caso)).toEqual(e1);
    });

    it('un caso grande (20 daños y 10 hallazgos de un tipo en una foto) se resuelve al instante', () => {
      const danos = Array.from({ length: 20 }, (_v, i) => ({ tipo: 'rayon', zona: [(i % 10) / 12, Math.floor(i / 10) / 3, 0.05, 0.05] as [number, number, number, number] }));
      const caso: Manifiesto = { dano: true, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos }] };
      const hs = Array.from({ length: 10 }, (_v, i) => enCelda(CELDAS_IA[i % 9]!, 'a.jpg', 'rayon'));
      const t0 = Date.now();
      const e = evaluar(hs, caso);
      expect(Date.now() - t0).toBeLessThan(500);
      expect(e.danos.filter((d) => d.detectado)).toHaveLength(10);
    });
  });

  // «Mismo lugar, tipo distinto» (dato aparte): un daño de la verdad PERDIDO por tipo (no hay un hallazgo de su tipo en esa foto) pero con un hallazgo de OTRO tipo en la
  // celda de su centro (regla de borde incluida). No cambia detectado, ubicado, falsos positivos ni sin pareja.
  describe('mismo lugar, tipo distinto', () => {
    const abolladura = (zonaDelDano: [number, number, number, number]): Manifiesto => ({ dano: true, fotos: [{ archivo: 'f.jpg', angulo: 'frontal', danos: [{ tipo: 'abolladura', zona: zonaDelDano }] }] });

    it('un daño perdido con un hallazgo de otro tipo en la celda de su centro lo anota, sin cambiar las métricas', () => {
      // abolladura [0.4, 0.4, 0.1, 0.1] → centro (0,45; 0,45) → «center»
      const e = evaluar([enCelda('center', 'f.jpg', 'rayon')], abolladura([0.4, 0.4, 0.1, 0.1]));
      expect(e.danos[0]).toMatchObject({ detectado: false, localizado: false, mismoLugarTipoDistinto: { tipo: 'rayon', borde: false } });
      expect(e.noCoincidentes).toBe(1);
      expect(e.hallazgos![0]).toMatchObject({ pareja: false, borde: false });
      expect(e.falsosPositivos).toEqual([]);
    });

    it('con la regla de borde: un hallazgo de otro tipo en la celda vecina a la línea también cuenta, y lo dice', () => {
      // centro (0,3367; 0,45): «center», a 0,0034 de la línea; el hallazgo está en «left»
      const e = evaluar([enCelda('left', 'f.jpg', 'rayon')], abolladura([0.3, 0.4, 0.0734, 0.1]));
      expect(e.danos[0]).toMatchObject({ detectado: false, mismoLugarTipoDistinto: { tipo: 'rayon', borde: true } });
    });

    it('prefiere el hallazgo de la celda del centro al de borde', () => {
      const e = evaluar([enCelda('left', 'f.jpg', 'rayon'), enCelda('center', 'f.jpg', 'golpe')], abolladura([0.3, 0.4, 0.0734, 0.1]));
      expect(e.danos[0]).toMatchObject({ mismoLugarTipoDistinto: { tipo: 'golpe', borde: false } });
    });

    it('no cuenta si el hallazgo está en otra celda, en otra foto o es del MISMO tipo; y un daño detectado queda en null', () => {
      const caso = abolladura([0.4, 0.4, 0.1, 0.1]);
      expect(evaluar([enCelda('top', 'f.jpg', 'rayon')], caso).danos[0]!.mismoLugarTipoDistinto ?? null).toBeNull();
      expect(evaluar([enCelda('center', 'otra.jpg', 'rayon')], caso).danos[0]!.mismoLugarTipoDistinto ?? null).toBeNull();
      const detectado = evaluar([enCelda('center', 'f.jpg', 'abolladura')], caso);
      expect(detectado.danos[0]).toMatchObject({ detectado: true });
      expect(detectado.danos[0]!.mismoLugarTipoDistinto ?? null).toBeNull();
    });

    it('sin zona no hay lugar: un hallazgo de otro tipo sin zona no cuenta', () => {
      const e = evaluar([h('f.jpg', 'rayon', null)], abolladura([0.4, 0.4, 0.1, 0.1]));
      expect(e.danos[0]!.mismoLugarTipoDistinto ?? null).toBeNull();
    });
  });

  it('con varios candidatos prefiere el del centro, luego el de borde y al final el que no ubica', () => {
    const cerca: Manifiesto = { dano: true, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.3, 0.4, 0.0734, 0.1] }] }] };
    const e = evaluar([enCelda('right', 'a.jpg'), enCelda('left', 'a.jpg'), enCelda('center', 'a.jpg')], cerca);
    expect(e.danos[0]).toMatchObject({ localizado: true, borde: false });
    expect(e.hallazgos!.map((x) => x.pareja)).toEqual([false, false, true]);
    const sinCentro = evaluar([enCelda('right', 'a.jpg'), enCelda('left', 'a.jpg')], cerca);
    expect(sinCentro.danos[0]).toMatchObject({ localizado: true, borde: true });
    expect(sinCentro.hallazgos!.map((x) => x.pareja)).toEqual([false, true]);
  });

  it('con varios candidatos del mismo tipo prefiere el que está bien ubicado, y cada hallazgo se usa UNA sola vez', () => {
    const lejos = enCelda('bottom-right');
    const cerca = enCelda('center');
    const e = evaluar([lejos, cerca]);
    expect(e.danos[0]).toMatchObject({ detectado: true, localizado: true });
    expect(e.noCoincidentes).toBe(1);
    // Dos daños del mismo tipo y un solo hallazgo: solo uno se detecta.
    const dos: Manifiesto = { dano: true, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.1, 0.1, 0.1, 0.1] }, { tipo: 'rayon', zona: [0.6, 0.6, 0.1, 0.1] }] }] };
    const e2 = evaluar([enCelda('top-left', 'a.jpg')], dos);
    expect(e2.danos.filter((d) => d.detectado)).toHaveLength(1);
  });

  it('en un carro CON daños los hallazgos sin pareja se cuentan aparte (no son falsos positivos)', () => {
    const e = evaluar([enCelda('top-left', 'capo.jpg')]);
    expect(e.noCoincidentes).toBe(1);
    expect(e.falsosPositivos).toEqual([]);
  });

  it('en un carro SIN daños, todo hallazgo es un falso positivo, con su banda de confianza', () => {
    const limpio: Manifiesto = { dano: false, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: [] }] };
    const e = evaluar([h('a.jpg', 'rayon', null, 0.2), h('a.jpg', 'golpe', null, 0.9), h('a.jpg', 'golpe', null, 0.5)], limpio);
    expect(e.falsosPositivos.map((f) => f.banda).sort()).toEqual(['alta', 'baja', 'media']);
    expect(e.danos).toEqual([]);
  });

  it('un carro sin daños y sin hallazgos: todo en cero', () => {
    const limpio: Manifiesto = { dano: false, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: [] }] };
    expect(evaluar([], limpio)).toEqual({ danos: [], falsosPositivos: [], noCoincidentes: 0, hallazgos: [] });
  });

  it('cada daño detectado dice en qué celda estaba el hallazgo con el que se emparejó (dato para diagnosticar los detectados fuera de lugar); el perdido, null', () => {
    // rayón marcado [0.4, 0.4, 0.1, 0.1] (centro «center»); el modelo lo señala en «top» (celda vecina)
    const e = evaluar([enCelda('top', 'frontal.jpg', 'rayon')]);
    expect(e.danos[0]).toMatchObject({ detectado: true, localizado: false, celdaDelHallazgo: 'top' });
    expect(e.danos[1]).toMatchObject({ tipo: 'golpe', detectado: false, celdaDelHallazgo: null });
    // un hallazgo sin celda (sin zona) empareja pero no tiene celda
    expect(evaluar([h('frontal.jpg', 'rayon', null)]).danos[0]).toMatchObject({ detectado: true, celdaDelHallazgo: null });
    // no cambia nada de lo demás
    expect(e.danos[0]!.localizado).toBe(false);
  });

  it('devuelve cada hallazgo con su celda, su confianza y si tiene PAREJA en la verdad (en un carro sin daños, nunca)', () => {
    const e = evaluar([enCelda('center', 'frontal.jpg', 'rayon', 0.72), enCelda('top-left', 'capo.jpg', 'golpe', 0.3)]);
    expect(e.hallazgos).toEqual([
      { fotoId: 'frontal.jpg', tipo: 'rayon', celda: 'center', confianza: 0.72, pareja: true, borde: false },
      { fotoId: 'capo.jpg', tipo: 'golpe', celda: 'top-left', confianza: 0.3, pareja: false, borde: false },
    ]);
    const limpio: Manifiesto = { dano: false, fotos: [{ archivo: 'a.jpg', angulo: 'frontal', danos: [] }] };
    expect(evaluar([h('a.jpg', 'rayon', null, 0.6)], limpio).hallazgos).toEqual([{ fotoId: 'a.jpg', tipo: 'rayon', celda: null, confianza: 0.6, pareja: false, borde: false }]);
  });
});

describe('desglosePorFoto y lineasDeDesglose: por foto, sin imágenes ni texto del modelo', () => {
  const caso: Manifiesto & { nombre: string } = {
    nombre: 'app-01',
    dano: true,
    fotos: [
      { archivo: 'trasera.jpg', angulo: 'trasera', danos: [{ tipo: 'abolladura', zona: [0.32, 0.42, 0.22, 0.2] }, { tipo: 'rayon', zona: [0.66, 0.73, 0.07, 0.04] }] },
      { archivo: 'capo.jpg', angulo: 'capo', danos: [] },
    ],
  };
  const hall = (fotoId: string, tipo: string, celda: (typeof CELDAS_IA)[number] | null, confianza: number): Hallazgo => ({ fotoId, tipo, zona: celda ? zonaDeCelda(celda) : null, confianza, celda });
  const evaluacion = evaluarCaso({ caso, hallazgos: [hall('trasera.jpg', 'abolladura', 'center', 0.82), hall('capo.jpg', 'rayon', 'top', 0.31)], bandaDe: banda });
  const filas = desglosePorFoto({ caso, evaluacion, aliasDe: new Map([['trasera.jpg', 'F2'], ['capo.jpg', 'F5']]) });

  it('una fila por foto de la verdad, con alias, toma, hallazgos (tipo, celda, confianza, pareja) y los daños perdidos', () => {
    expect(filas).toEqual([
      { foto: 'trasera.jpg', alias: 'F2', toma: 'trasera', hallazgos: [{ tipo: 'abolladura', celda: 'center', confianza: 0.82, pareja: true, borde: false }], perdidos: ['rayon'], mismoLugar: [] },
      { foto: 'capo.jpg', alias: 'F5', toma: 'capo', hallazgos: [{ tipo: 'rayon', celda: 'top', confianza: 0.31, pareja: false, borde: false }], perdidos: [], mismoLugar: [] },
    ]);
  });

  it('anota por foto los daños perdidos que tienen «mismo lugar, tipo distinto» (perdido, tipo del hallazgo y si fue por borde)', () => {
    // el rayón marcado [0.66, 0.73, 0.07, 0.04] (centro 0,695; 0,75 → bottom-right) lo señala el modelo como «golpe» en bottom-right
    const ev2 = evaluarCaso({ caso, hallazgos: [hall('trasera.jpg', 'abolladura', 'center', 0.82), hall('trasera.jpg', 'golpe', 'bottom-right', 0.6)], bandaDe: banda });
    const f = desglosePorFoto({ caso, evaluacion: ev2, aliasDe: new Map([['trasera.jpg', 'F2']]) });
    expect(f[0]!.perdidos).toEqual(['rayon']);
    expect(f[0]!.mismoLugar).toEqual([{ perdido: 'rayon', tipo: 'golpe', borde: false }]);
    const t = lineasDeDesglose({ nombre: 'app-01', grupo: 'ajuste', conDanos: true, filas: f }).join('\n');
    expect(t).toMatch(/perdidos: rayon · mismo lugar, tipo distinto: rayon ← golpe/);
  });

  it('sin alias conocido la fila dice «-» (nunca undefined)', () => {
    const sin = desglosePorFoto({ caso, evaluacion, aliasDe: new Map() });
    expect(sin.map((f) => f.alias)).toEqual(['-', '-']);
  });

  it('las líneas dicen carro, grupo, alias, toma, tipo, celda, confianza y pareja; sin texto de respuesta', () => {
    const t = lineasDeDesglose({ nombre: 'app-01', grupo: 'ajuste', conDanos: true, filas }).join('\n');
    expect(t).toContain('app-01');
    expect(t).toContain('ajuste');
    expect(t).toMatch(/F2 · trasera · abolladura center 0\.82 con pareja/);
    expect(t).toMatch(/perdidos: rayon/);
    expect(t).toMatch(/F5 · capo · rayon top 0\.31 sin pareja/);
    expect(t).not.toMatch(/undefined|null|NaN/);
  });

  it('un hallazgo que acierta por la regla de borde lo dice: «con pareja (borde)»', () => {
    const t = lineasDeDesglose({
      nombre: 'app-02',
      grupo: 'examen',
      conDanos: true,
      filas: [{ foto: 'frontal.jpg', alias: 'F3', toma: 'frontal', hallazgos: [{ tipo: 'abolladura', celda: 'center', confianza: 0.6, pareja: true, borde: true }], perdidos: [] }],
    }).join('\n');
    expect(t).toMatch(/F3 · frontal · abolladura center 0\.60 con pareja \(borde\)/);
  });

  it('una foto sin hallazgos ni daños dice «sin hallazgos»; un hallazgo sin celda dice «sin zona»', () => {
    const t = lineasDeDesglose({
      nombre: 'c',
      grupo: 'examen',
      conDanos: false,
      filas: [
        { foto: 'a.jpg', alias: 'F1', toma: 'frontal', hallazgos: [], perdidos: [] },
        { foto: 'b.jpg', alias: 'F2', toma: 'capo', hallazgos: [{ tipo: 'golpe', celda: null, confianza: 0.5, pareja: false }], perdidos: [] },
      ],
    }).join('\n');
    expect(t).toMatch(/F1 · frontal · sin hallazgos/);
    expect(t).toMatch(/F2 · capo · golpe sin zona 0\.50 sin pareja/);
    expect(t).toContain('sin daños');
  });
});

describe('resumir', () => {
  const lote = (ok: boolean, extra: Partial<LoteMedido> = {}): LoteMedido => ({ ok, tokens: 1000, ms: 2000, ...extra });
  const conDanos = (detectados: number, total: number) => ({
    danos: Array.from({ length: total }, (_v, i) => ({ foto: 'a.jpg', tipo: 'rayon', detectado: i < detectados, localizado: i < detectados / 2, iou: i < detectados ? 0.4 : null })),
    falsosPositivos: [] as Array<{ banda: string }>,
    noCoincidentes: 0,
  });

  it('calcula porcentajes, solapamiento medio, falsos positivos por banda, lotes inválidos por causa, costo y tiempo por servicio', () => {
    const r = resumir({
      modelo: 'm',
      evaluaciones: [conDanos(8, 10), { danos: [], falsosPositivos: [{ banda: 'baja' }, { banda: 'alta' }], noCoincidentes: 3 }],
      lotes: [lote(true), lote(true), lote(false, { causa: 'json_invalido' }), lote(false, { causa: 'json_invalido' }), lote(false, { causa: 'tiempo_agotado' })],
      servicios: 2,
      precioUsdPorMillon: 2,
    });
    expect(r.danosTotal).toBe(10);
    expect(r.danosDetectados).toBe(8);
    expect(r.detectadosPct).toBe(80);
    expect(r.localizados).toBe(4);
    expect(r.localizadosPctDeDetectados).toBe(50);
    expect(r.iouPromedio).toBeCloseTo(0.4, 10);
    expect(r.falsosPositivosSinDanos).toEqual({ total: 2, baja: 1, media: 0, alta: 1 });
    expect(r.noCoincidentes).toBe(3);
    expect(r.lotes).toEqual({ total: 5, validos: 2, invalidos: 3, validosPct: 40, causas: { json_invalido: 2, tiempo_agotado: 1 } });
    expect(r.tokens).toBe(5000);
    expect(r.costoPorServicioUsd).toBeCloseTo((5000 / 1_000_000) * 2 / 2, 10);
    expect(r.msPorServicio).toBe(5000);
  });

  it('cuenta los daños perdidos y, aparte, cuántos de ellos tienen «mismo lugar, tipo distinto» (sin tocar las demás métricas)', () => {
    const e = {
      danos: [
        { foto: 'a.jpg', tipo: 'rayon', detectado: true, localizado: true, iou: null },
        { foto: 'a.jpg', tipo: 'golpe', detectado: false, localizado: false, iou: null, mismoLugarTipoDistinto: { tipo: 'rayon', borde: false } },
        { foto: 'a.jpg', tipo: 'golpe', detectado: false, localizado: false, iou: null, mismoLugarTipoDistinto: null },
        { foto: 'a.jpg', tipo: 'golpe', detectado: false, localizado: false, iou: null },
      ],
      falsosPositivos: [] as Array<{ banda: string }>,
      noCoincidentes: 0,
    };
    const r = resumir({ modelo: 'm', evaluaciones: [e], lotes: [lote(true)], servicios: 1, precioUsdPorMillon: 1 });
    expect(r.danosPerdidos).toBe(3);
    expect(r.mismoLugarTipoDistinto).toBe(1);
    expect(r.danosDetectados).toBe(1);
    expect(r.localizados).toBe(1);
  });

  it('cuenta cuántos de los ubicados bien lo son por la regla de borde', () => {
    const e = {
      danos: [
        { foto: 'a.jpg', tipo: 'rayon', detectado: true, localizado: true, iou: null, borde: true },
        { foto: 'a.jpg', tipo: 'golpe', detectado: true, localizado: true, iou: null, borde: false },
        { foto: 'a.jpg', tipo: 'golpe', detectado: true, localizado: false, iou: null, borde: false },
      ],
      falsosPositivos: [] as Array<{ banda: string }>,
      noCoincidentes: 0,
    };
    const r = resumir({ modelo: 'm', evaluaciones: [e], lotes: [lote(true)], servicios: 1, precioUsdPorMillon: 1 });
    expect(r.localizados).toBe(2);
    expect(r.ubicadosPorBorde).toBe(1);
  });

  it('sin daños marcados ni lotes, los porcentajes son «no disponible» (null), nunca NaN', () => {
    const r = resumir({ modelo: 'm', evaluaciones: [], lotes: [], servicios: 0, precioUsdPorMillon: 1 });
    expect(r.detectadosPct).toBeNull();
    expect(r.lotes.validosPct).toBeNull();
    expect(r.iouPromedio).toBeNull();
    expect(r.costoPorServicioUsd).toBeNull();
    expect(r.msPorServicio).toBeNull();
    expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity/);
  });

  it('costoUsd: tokens × precio por millón; entradas inválidas → null', () => {
    expect(costoUsd(500_000, 2)).toBe(1);
    expect(costoUsd(-1, 2)).toBeNull();
    expect(costoUsd(10, Number.NaN)).toBeNull();
  });
});

describe('decidir: el criterio de design §14', () => {
  const resumenCon = (cambios: { detectados?: number; fp?: { total: number; baja: number }; validos?: number }) => {
    const detectados = cambios.detectados ?? 10;
    const fp = cambios.fp ?? { total: 0, baja: 0 };
    const validos = cambios.validos ?? 20;
    return resumir({
      modelo: 'm',
      evaluaciones: [
        { danos: Array.from({ length: 10 }, (_v, i) => ({ foto: 'a', tipo: 'rayon', detectado: i < detectados, localizado: false, iou: null })), falsosPositivos: [], noCoincidentes: 0 },
        { danos: [], falsosPositivos: [...Array(fp.baja).fill({ banda: 'baja' }), ...Array(fp.total - fp.baja).fill({ banda: 'alta' })], noCoincidentes: 0 },
      ],
      lotes: Array.from({ length: 20 }, (_v, i) => ({ ok: i < validos, causa: 'json_invalido', tokens: 1, ms: 1 })),
      servicios: 2,
      precioUsdPorMillon: 1,
    });
  };

  it('el criterio es el del diseño', () => {
    expect(CRITERIO).toEqual({ minimoDetectadosPct: 70, minimoLotesValidosPct: 95, maximoFalsosPositivosConfianzaBaja: 1 });
  });

  it('cumple todo y la privacidad está verificada → apto', () => {
    expect(decidir(resumenCon({}), { privacidadVerificada: true })).toMatchObject({ veredicto: 'apto', pasaCalidad: true, pasaPrivacidad: true, motivos: [] });
  });

  it('cumple la calidad pero SIN privacidad verificada → no pasa a producción', () => {
    expect(decidir(resumenCon({})).veredicto).toBe('no_apto_privacidad');
    expect(decidir(resumenCon({}), { privacidadVerificada: false })).toMatchObject({ pasaCalidad: true, pasaPrivacidad: false });
  });

  it('daños detectados: 7 de 10 (70 %) pasa; 6 de 10 no', () => {
    expect(decidir(resumenCon({ detectados: 7 }), { privacidadVerificada: true }).pasaCalidad).toBe(true);
    const d = decidir(resumenCon({ detectados: 6 }), { privacidadVerificada: true });
    expect(d.pasaCalidad).toBe(false);
    expect(d.veredicto).toBe('no_apto_calidad');
    expect(d.motivos.join(' ')).toMatch(/60 %/);
  });

  it('falsos positivos en carros sin daños: 0 pasa; 1 de confianza baja pasa; 1 de confianza alta no; 2 de confianza baja no', () => {
    const pasa = (fp: { total: number; baja: number }) => decidir(resumenCon({ fp }), { privacidadVerificada: true }).pasaCalidad;
    expect(pasa({ total: 0, baja: 0 })).toBe(true);
    expect(pasa({ total: 1, baja: 1 })).toBe(true);
    expect(pasa({ total: 1, baja: 0 })).toBe(false);
    expect(pasa({ total: 2, baja: 2 })).toBe(false);
  });

  it('lotes válidos: 19 de 20 (95 %) pasa; 18 de 20 no', () => {
    expect(decidir(resumenCon({ validos: 19 }), { privacidadVerificada: true }).pasaCalidad).toBe(true);
    expect(decidir(resumenCon({ validos: 18 }), { privacidadVerificada: true }).pasaCalidad).toBe(false);
  });

  it('sin datos (null) nunca pasa', () => {
    const vacio = resumir({ modelo: 'm', evaluaciones: [], lotes: [], servicios: 0, precioUsdPorMillon: 1 });
    expect(decidir(vacio, { privacidadVerificada: true }).pasaCalidad).toBe(false);
  });

  it('recomendar: entre los aptos elige el que más detecta y, a igualdad, el más barato; si ninguno, IA apagada', () => {
    const apto = (modelo: string, detectados: number, precio: number) => {
      const resumen = { ...resumenCon({ detectados }), modelo, costoPorServicioUsd: precio };
      return { resumen, decision: decidir(resumen, { privacidadVerificada: true }) };
    };
    expect(recomendar([apto('a', 8, 0.01), apto('b', 9, 0.05), apto('c', 9, 0.02)]).modelo).toBe('c');
    const noApto = { resumen: resumenCon({ detectados: 1 }), decision: decidir(resumenCon({ detectados: 1 }), { privacidadVerificada: true }) };
    const r = recomendar([noApto]);
    expect(r.modelo).toBeNull();
    expect(r.texto).toMatch(/APAGADA/);
  });
});

describe('configuración por entorno (nunca por argumento) y argumentos', () => {
  const completo = {
    COMPARAR_DEEPSEEK_BASE_URL: 'https://proveedor.invalido/v1',
    COMPARAR_DEEPSEEK_MODEL: 'modelo',
    COMPARAR_DEEPSEEK_API_KEY: 'llave-de-juguete',
    COMPARAR_DEEPSEEK_PRECIO_USD_POR_MILLON: '0.6',
  };

  it('completa → lista; privacidad solo con «si»', () => {
    expect(configuracionDe('deepseek', completo)).toMatchObject({ completa: true, faltan: [], precioUsdPorMillon: 0.6, privacidadVerificada: false });
    expect(configuracionDe('deepseek', { ...completo, COMPARAR_DEEPSEEK_PRIVACIDAD_VERIFICADA: 'SI' }).privacidadVerificada).toBe(true);
    expect(configuracionDe('deepseek', { ...completo, COMPARAR_DEEPSEEK_PRIVACIDAD_VERIFICADA: 'true' }).privacidadVerificada).toBe(false);
  });

  it('lo que falta se nombra (solo nombres de variables, nunca valores)', () => {
    const c = configuracionDe('deepseek', { COMPARAR_DEEPSEEK_API_KEY: 'llave-de-juguete' });
    expect(c.completa).toBe(false);
    expect(c.faltan).toEqual(['COMPARAR_DEEPSEEK_BASE_URL', 'COMPARAR_DEEPSEEK_MODEL']);
    expect(JSON.stringify(c.faltan)).not.toContain('llave-de-juguete');
  });

  it('el precio es opcional: sin él la configuración está completa y el costo sale «n/d» (null)', () => {
    const { COMPARAR_DEEPSEEK_PRECIO_USD_POR_MILLON: _precio, ...sinPrecio } = completo;
    const c = configuracionDe('deepseek', sinPrecio);
    expect(c.completa).toBe(true);
    expect(Number.isNaN(c.precioUsdPorMillon)).toBe(true);
  });

  describe('respaldo en las VISION_* de la app (la llave que ya está en backend/.env)', () => {
    const vision = { VISION_BASE_URL: 'https://proveedor.invalido/v1', VISION_MODEL: 'modelo-v', VISION_API_KEY: 'llave-vision' };

    it('sin variables propias usa VISION_BASE_URL, VISION_MODEL y VISION_API_KEY', () => {
      const c = configuracionDe('kavantic', vision);
      expect(c).toMatchObject({ completa: true, faltan: [], baseUrl: vision.VISION_BASE_URL, modelo: 'modelo-v', llave: 'llave-vision' });
    });

    it('una variable propia gana sobre el respaldo, campo por campo', () => {
      const c = configuracionDe('kavantic', { ...vision, COMPARAR_KAVANTIC_MODEL: 'otro-modelo' });
      expect(c).toMatchObject({ modelo: 'otro-modelo', llave: 'llave-vision' });
    });

    it('con el respaldo incompleto sigue nombrando lo que falta (las variables PROPIAS, no la llave)', () => {
      const c = configuracionDe('kavantic', { VISION_API_KEY: 'llave-vision' });
      expect(c.completa).toBe(false);
      expect(c.faltan).toEqual(['COMPARAR_KAVANTIC_BASE_URL', 'COMPARAR_KAVANTIC_MODEL']);
    });

    it('el respaldo también debe ser https sin credenciales', () => {
      expect(configuracionDe('kavantic', { ...vision, VISION_BASE_URL: 'http://proveedor.invalido/v1' }).completa).toBe(false);
    });
  });

  it.each([
    ['http sin cifrar', { COMPARAR_DEEPSEEK_BASE_URL: 'http://proveedor.invalido/v1' }],
    ['con credenciales', { COMPARAR_DEEPSEEK_BASE_URL: 'https://u:p@proveedor.invalido/v1' }],
    ['precio cero', { COMPARAR_DEEPSEEK_PRECIO_USD_POR_MILLON: '0' }],
    ['precio con texto', { COMPARAR_DEEPSEEK_PRECIO_USD_POR_MILLON: 'barato' }],
  ])('%s → configuración con problemas, no completa', (_n, cambio) => {
    const c = configuracionDe('deepseek', { ...completo, ...cambio });
    expect(c.completa).toBe(false);
    expect(c.problemas.length).toBeGreaterThan(0);
  });

  it('etiquetas: se aceptan letras y números; vacías, repetidas o raras se rechazan', () => {
    expect(leerEtiquetas('deepseek, openai ,claude')).toEqual(['deepseek', 'openai', 'claude']);
    for (const malo of [undefined, '', ',', 'a b', 'a/b', '1a', 'x'.repeat(21), 'a,A']) expect(() => leerEtiquetas(malo)).toThrow(ErrorComparativa);
  });
});

describe('leerCasos: lee una carpeta de carros (sintética, en el directorio temporal)', () => {
  let carpeta = '';
  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'comparativa-hu15-'));
  });
  afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

  const sembrar = (nombre: string, manifiesto: unknown, archivos = ['frontal.jpg']) => {
    mkdirSync(join(carpeta, nombre));
    writeFileSync(join(carpeta, nombre, 'verdad.json'), JSON.stringify(manifiesto));
    for (const a of archivos) writeFileSync(join(carpeta, nombre, a), Buffer.from('no-es-una-foto-real'));
  };
  const limpio = { dano: false, fotos: [{ archivo: 'frontal.jpg', angulo: 'frontal', danos: [] }] };

  it('lee los carros en orden, con su manifiesto', () => {
    sembrar('carro-02', limpio);
    sembrar('carro-01', { dano: true, fotos: [{ archivo: 'frontal.jpg', angulo: 'frontal', danos: [{ tipo: 'rayon', zona: [0.1, 0.1, 0.2, 0.2] }] }] });
    const casos = leerCasos(carpeta);
    expect(casos.map((c) => c.nombre)).toEqual(['carro-01', 'carro-02']);
    expect(casos[0]!.dano).toBe(true);
  });

  it('falta verdad.json, falta una foto, carpeta vacía o nombre raro → ErrorComparativa', () => {
    expect(() => leerCasos(carpeta)).toThrow(/ninguna subcarpeta/);
    mkdirSync(join(carpeta, 'sin-manifiesto'));
    expect(() => leerCasos(carpeta)).toThrow(/verdad\.json/);
    rmSync(join(carpeta, 'sin-manifiesto'), { recursive: true });
    sembrar('sin-foto', limpio, []);
    expect(() => leerCasos(carpeta)).toThrow(/no existe una de las fotos/);
    rmSync(join(carpeta, 'sin-foto'), { recursive: true });
    mkdirSync(join(carpeta, 'nombre raro'));
    expect(() => leerCasos(carpeta)).toThrow(/subcarpeta/);
  });

  it('un manifiesto inválido nombra el carro y no repite contenido', () => {
    sembrar('carro-roto', { dano: true, fotos: [{ archivo: 'frontal.jpg', angulo: 'frontal', danos: [] }] });
    expect(() => leerCasos(carpeta)).toThrow(/carro-roto/);
  });
});

describe('grupos «ajuste» y «examen»: el informe los separa', () => {
  const lote = (ok = true): LoteMedido => ({ ok, tokens: 1000, ms: 2000 });
  const ev = (detectados: number, total: number, fp = 0) => ({
    danos: Array.from({ length: total }, (_v, i) => ({ foto: 'a.jpg', tipo: 'rayon', detectado: i < detectados, localizado: i < detectados, iou: null as number | null })),
    falsosPositivos: Array.from({ length: fp }, () => ({ banda: 'baja' })),
    noCoincidentes: 0,
    hallazgos: [],
  });
  const item = (grupo: 'ajuste' | 'examen' | undefined, evaluacion: ReturnType<typeof ev>, lotes: LoteMedido[] = [lote()]) => ({ caso: { grupo }, evaluacion, lotes });

  it('resumirPorGrupo da el resumen de todos y el de cada grupo con carros (sin carros del grupo → null)', () => {
    const g = resumirPorGrupo({ modelo: 'm', items: [item(undefined, ev(2, 4)), item('ajuste', ev(1, 2)), item('examen', ev(3, 3))], precioUsdPorMillon: 1 });
    expect(g.todos.danosTotal).toBe(9);
    expect(g.ajuste?.danosTotal).toBe(6);
    expect(g.ajuste?.danosDetectados).toBe(3);
    expect(g.examen?.danosTotal).toBe(3);
    expect(g.examen?.danosDetectados).toBe(3);
    expect(g.todos.lotes.total).toBe(3);
    expect(g.examen?.lotes.total).toBe(1);
    const soloAjuste = resumirPorGrupo({ modelo: 'm', items: [item(undefined, ev(1, 2))], precioUsdPorMillon: 1 });
    expect(soloAjuste.examen).toBeNull();
    expect(soloAjuste.ajuste?.danosTotal).toBe(2);
  });

  it('el informe muestra cada grupo por separado y dice sobre cuál se calculó el veredicto (examen si lo hay)', () => {
    const g = resumirPorGrupo({ modelo: 'deepseek', items: [item('ajuste', ev(1, 4)), item('examen', ev(3, 3))], precioUsdPorMillon: Number.NaN });
    const t = informeModelo({ modelo: 'deepseek', grupos: g, privacidadVerificada: false }).join('\n');
    expect(t).toContain('[deepseek]');
    expect(t).toMatch(/Grupo ajuste · 1 carro/);
    expect(t).toMatch(/Grupo examen · 1 carro/);
    expect(t).toMatch(/veredicto calculado sobre el grupo examen/);
    // el examen detecta 3/3 y el ajuste 1/4: el veredicto sale del examen, no del conjunto
    expect(t).toMatch(/no_apto_privacidad/);
    expect(t).not.toMatch(/undefined|null|NaN/);
  });

  it('un examen SIN daños (solo carros limpios) no rompe nada: el informe dice «sin examen independiente» y el veredicto sale de ajuste', () => {
    const limpio = (fp: number) => ({ danos: [], falsosPositivos: Array.from({ length: fp }, () => ({ banda: 'baja' })), noCoincidentes: 0, hallazgos: [] });
    const g = resumirPorGrupo({ modelo: 'm', items: [item('ajuste', ev(3, 3)), item('examen', limpio(0)), item('examen', limpio(1))], precioUsdPorMillon: Number.NaN });
    expect(g.examen?.danosTotal).toBe(0);
    expect(g.examen?.falsosPositivosSinDanos.total).toBe(1);
    const t = informeModelo({ modelo: 'm', grupos: g, privacidadVerificada: false }).join('\n');
    expect(t).toMatch(/sin examen independiente: veredicto calculado sobre ajuste/);
    expect(t).not.toMatch(/veredicto calculado sobre el grupo examen/);
    // ajuste detecta 3/3 y es válido: el veredicto es el de ajuste (sin privacidad verificada), no «no_apto_calidad» por un examen sin daños
    expect(t).toMatch(/no_apto_privacidad/);
    expect(t).toMatch(/Grupo examen · 2 carros/);
    expect(t).not.toMatch(/undefined|null|NaN/);
    expect(baseDelVeredicto(g)).toBe(g.ajuste);
  });

  it('con un examen que sí tiene daños el veredicto sigue saliendo del examen', () => {
    const g = resumirPorGrupo({ modelo: 'm', items: [item('ajuste', ev(1, 4)), item('examen', ev(3, 3))], precioUsdPorMillon: 1 });
    expect(baseDelVeredicto(g)).toBe(g.examen);
  });

  it('sin carros de examen el veredicto sale de ajuste (que es todo) y el informe lo avisa', () => {
    const g = resumirPorGrupo({ modelo: 'm', items: [item(undefined, ev(1, 4))], precioUsdPorMillon: 1 });
    const t = informeModelo({ modelo: 'm', grupos: g, privacidadVerificada: true }).join('\n');
    expect(t).toMatch(/sin examen independiente: veredicto calculado sobre ajuste/);
    expect(t).toMatch(/no_apto_calidad/);
  });

  it('el informe dice «ubicados bien» (centro de la caja en la celda) y ya no imprime el solapamiento', () => {
    const g = resumirPorGrupo({ modelo: 'm', items: [item('ajuste', ev(2, 3))], precioUsdPorMillon: 1 });
    const t = informeModelo({ modelo: 'm', grupos: g, privacidadVerificada: false }).join('\n');
    expect(t).toMatch(/ubicados bien: 2/);
    expect(t).toMatch(/por borde: 0/);
    expect(t).toMatch(/mismo lugar, tipo distinto: 0 de 1 perdidos/);
    expect(t).not.toMatch(/solapamiento/i);
  });
});

describe('resumenDiagnostico: solo números y tipos del enum, nunca el texto del modelo', () => {
  it('lista también la celda (solo si es una de las 9 del enum) para ver cómo ubica el modelo', () => {
    const r = resumenDiagnostico('{"hallazgos":[{"tipo":"rayon","celda":"Top-Left","descripcion":"texto-secreto"},{"tipo":"golpe","celda":"en el medio"},{"tipo":"golpe"}]}');
    expect(r.map((x) => x.celda)).toEqual(['top-left', null, null]);
    expect(JSON.stringify(r)).not.toMatch(/secreto|medio/);
  });

  it('lista tipo y zona de cada hallazgo, también los que el validador descartaría (zona fuera de la imagen)', () => {
    const texto = '{"hallazgos":[{"foto":"F1","tipo":"rayon","zona":[0.1,0.2,0.3,0.4],"confianza":0.9,"descripcion":"texto-secreto"},{"foto":"F1","tipo":"golpe","zona":[120,80,300,200],"descripcion":"otro-secreto"}]}';
    expect(resumenDiagnostico(texto)).toEqual([
      { tipo: 'rayon', celda: null, zona: [0.1, 0.2, 0.3, 0.4] },
      { tipo: 'golpe', celda: null, zona: [120, 80, 300, 200] },
    ]);
    expect(JSON.stringify(resumenDiagnostico(texto))).not.toContain('secreto');
  });

  it('un tipo que no es del enum sale como «?», y una zona que no son 4 números como null', () => {
    const r = resumenDiagnostico('{"hallazgos":[{"tipo":"texto-del-modelo","zona":"arriba"},{"tipo":"rayon","zona":[1,2,"x",4]},{"tipo":"rayon"}]}');
    expect(r).toEqual([{ tipo: '?', celda: null, zona: null }, { tipo: 'rayon', celda: null, zona: null }, { tipo: 'rayon', celda: null, zona: null }]);
  });

  it('texto con basura alrededor se tolera; JSON roto o sin lista da lista vacía', () => {
    expect(resumenDiagnostico('Aquí va: {"hallazgos":[{"tipo":"rayon","zona":[0,0,1,1]}]} fin')).toHaveLength(1);
    for (const malo of ['', 'no es json', '{"hallazgos":3}', '{"otro":[]}', '{', null as never]) expect(resumenDiagnostico(malo)).toEqual([]);
  });

  it('limita a 20 hallazgos', () => {
    const muchos = JSON.stringify({ hallazgos: Array.from({ length: 50 }, () => ({ tipo: 'rayon', zona: [0, 0, 1, 1] })) });
    expect(resumenDiagnostico(muchos)).toHaveLength(20);
  });
});

describe('el guion respeta las reglas (contrato de fuente)', () => {
  const codigo = readFileSync(join(import.meta.dirname, 'comparar-detectores-hu15.mjs'), 'utf8').replace(/\r\n/g, '\n');
  const sinComentarios = codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('es de SOLO LECTURA: no escribe archivos, ni usa la base, ni Storage, ni Supabase', () => {
    expect(sinComentarios).not.toMatch(/writeFile|appendFile|createWriteStream|mkdirSync|rmSync|unlinkSync|renameSync|copyFile/);
    expect(sinComentarios).not.toMatch(/supabase|createClient|\.insert\(|\.update\(|\.delete\(|\.upload\(|\.rpc\(/i);
  });

  it('se niega a leer una carpeta dentro del repo ANTES de leer cualquier cosa de ella', () => {
    const iRechazo = sinComentarios.indexOf('rechazarCarpetaDelRepo(args.carpeta, raizRepo)');
    const iLectura = sinComentarios.indexOf('leerCasos(args.carpeta)');
    expect(iRechazo).toBeGreaterThan(-1);
    expect(iRechazo).toBeLessThan(iLectura);
  });

  it('por defecto NO llama a nadie: las llamadas reales exigen --llamadas-reales y --confirmo', () => {
    expect(sinComentarios).toContain("--llamadas-reales exige --confirmo");
    const iSeco = sinComentarios.indexOf('if (!args.reales) {');
    const iLlamada = sinComentarios.indexOf('detector.detectar(');
    expect(iSeco).toBeGreaterThan(-1);
    expect(iSeco).toBeLessThan(iLlamada);
  });

  it('la llave, la URL y el modelo salen SOLO del entorno: ningún argumento los recibe y nada se escribe en el código', () => {
    expect(sinComentarios).not.toMatch(/--(llave|api-key|key|url|base-url)/i);
    expect(sinComentarios).not.toMatch(/sk-[A-Za-z0-9_-]{16,}/);
    expect(sinComentarios).not.toMatch(/https?:\/\//);
    expect(sinComentarios).not.toMatch(/console\.\w+\([^)]*(llave|\.llave|baseUrl)/);
  });

  it('no imprime respuestas del modelo ni fotos: solo métricas, y el error inesperado no lleva detalles', () => {
    expect(sinComentarios).not.toMatch(/console\.\w+\([^)]*(textoRespuesta|jpeg|limpio|readFileSync)/);
    expect(sinComentarios).toContain('sin detalles para no filtrar datos');
  });

  it('usa el detector, el validador y las bandas REALES del backend (compilados), con el silencio como logger', () => {
    for (const modulo of ['detector-danos.compatible-openai.js', 'validador-salida.js', 'bandas-confianza.js', 'lotes.js', 'prompt-danos.js']) expect(sinComentarios).toContain(modulo);
    expect(sinComentarios).toContain('warn: () => undefined');
  });

  it('lee backend/.env (como los demás scripts) ANTES de leer la configuración, y no imprime ningún valor del entorno', () => {
    const iEnv = sinComentarios.indexOf("process.loadEnvFile('.env')");
    const iConfig = sinComentarios.indexOf('configuracionDe(e, process.env)');
    expect(iEnv).toBeGreaterThan(-1);
    expect(iEnv).toBeLessThan(iConfig);
    expect(sinComentarios).not.toMatch(/console\.\w+\([^)]*process\.env/);
  });

  it('el modo --diagnostico imprime solo lo que devuelve resumenDiagnostico (números y tipos), nunca el texto de la respuesta', () => {
    expect(sinComentarios).toContain("'--diagnostico'");
    expect(sinComentarios).toContain('resumenDiagnostico(salida.textoRespuesta)');
    expect(sinComentarios).not.toMatch(/console\.\w+\([^)]*textoRespuesta/);
  });

  it('--lote=N (1 a 5) cambia cuántas fotos van en cada llamada, para medir si menos fotos por llamada detecta mejor', () => {
    expect(sinComentarios).toContain("'--lote'");
    expect(sinComentarios).toContain('construirLotes(c.fotos.map((f) => ({ fotoId: f.archivo, angulo: f.angulo })), args.lote)');
    expect(sinComentarios).toMatch(/--lote debe ser un entero entre 1 y 5/);
  });

  it('el informe imprime el desglose por foto y los grupos, solo con lo que devuelven las funciones puras (nunca el texto de la respuesta)', () => {
    expect(sinComentarios).toContain('desglosePorFoto(');
    expect(sinComentarios).toContain('lineasDeDesglose(');
    expect(sinComentarios).toContain('resumirPorGrupo(');
    expect(sinComentarios).toContain('informeModelo(');
    expect(sinComentarios).toContain('construirLotes(');
    expect(sinComentarios).not.toMatch(/console\.\w+\([^)]*(textoRespuesta|jpeg|readFileSync)/);
  });

  it('--tamano-lote=N es el mismo ajuste que --lote=N (solo para el diagnóstico, no toca TAMANO_LOTE ni los topes de producción) y no se pueden dar los dos', () => {
    expect(sinComentarios).toContain("'--tamano-lote'");
    expect(sinComentarios).toContain("opciones['--tamano-lote'] ?? opciones['--lote'] ?? 5");
    expect(sinComentarios).toContain('--lote y --tamano-lote son lo mismo: usa solo uno');
    expect(sinComentarios).not.toMatch(/TAMANO_LOTE|maxLlamadasPorServicio|maxTokensPorServicio/);
  });

  it('pone un tope a las llamadas (--maximo-llamadas) y a las fotos y casos de entrada', () => {
    expect(sinComentarios).toContain('--maximo-llamadas');
    expect(sinComentarios).toContain('LIMITES_ENTRADA.maxFotosTotal');
  });
});
