import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CELDAS, LIMITE_COMENTARIO, OPCIONES_TIPO, construirEntradaHallazgo, esperaParaRenovarUrlMs, validarFormularioHallazgo, zonaDeCelda } from './formulario';
import { TIPOS_DANO } from './tipos';
import { rectanguloEnPixeles } from './geometria';

// HU15 · T35 · RH15-24, RH15-63. El formulario «Agregar hallazgo» del conductor: tipo del enum cerrado, foto, comentario corto y una zona APROXIMADA
// elegida en una cuadrícula de 3 × 3 (botones grandes y accesibles: no se pide dibujar con el dedo). Puro y con pruebas; la pantalla solo lo pinta.
const FEO = /NaN|undefined|null|\[object/;

describe('OPCIONES_TIPO: el enum cerrado del backend con sus etiquetas (contrato de fuente)', () => {
  const fuente = readFileSync(join(__dirname, '../../../../../backend/src/reportes-inicial/domain/tipos-dano.ts'), 'utf8');
  const etiquetasBackend = Object.fromEntries([...fuente.matchAll(/^\s{2}([a-z_]+):\s*'([^']+)',?$/gm)].map((m) => [m[1], m[2]]));

  it('encuentra las etiquetas del backend (la prueba no pasa en vacío)', () => {
    expect(Object.keys(etiquetasBackend)).toEqual([...TIPOS_DANO]);
  });

  it('ofrece exactamente los 5 tipos, en el mismo orden y con la misma etiqueta que el backend', () => {
    expect(OPCIONES_TIPO.map((o) => o.tipo)).toEqual([...TIPOS_DANO]);
    for (const o of OPCIONES_TIPO) expect(o.etiqueta, o.tipo).toBe(etiquetasBackend[o.tipo]);
  });
});

describe('CELDAS y zonaDeCelda: la zona aproximada elegida en una cuadrícula', () => {
  it('son 9 celdas con textos distintos, en español, de arriba abajo y de izquierda a derecha', () => {
    expect(CELDAS).toHaveLength(9);
    expect(new Set(CELDAS.map((c) => c.corto)).size).toBe(9);
    expect(new Set(CELDAS.map((c) => c.largo)).size).toBe(9);
    expect(CELDAS.map((c) => [c.fila, c.columna])).toEqual([[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]]);
    for (const c of CELDAS) expect(`${c.corto} ${c.largo}`).not.toMatch(FEO);
  });

  it('la zona de cada celda es un tercio de la foto, dentro de ella y válida para el backend', () => {
    for (const c of CELDAS) {
      const z = zonaDeCelda(c.fila, c.columna);
      expect(z).not.toBeNull();
      expect(z!.ancho).toBeCloseTo(1 / 3, 3);
      expect(z!.alto).toBeCloseTo(1 / 3, 3);
      expect(z!.x + z!.ancho).toBeLessThanOrEqual(1 + 1e-9);
      expect(z!.y + z!.alto).toBeLessThanOrEqual(1 + 1e-9);
      expect(rectanguloEnPixeles(z, 300, 300), `${c.fila},${c.columna}`).not.toBeNull();
    }
  });

  it('las celdas se reparten la foto sin salirse: la esquina de abajo a la derecha llega justo al borde', () => {
    expect(zonaDeCelda(0, 0)).toEqual({ x: 0, y: 0, ancho: 0.3333, alto: 0.3333 });
    expect(zonaDeCelda(1, 1)).toEqual({ x: 0.3333, y: 0.3333, ancho: 0.3334, alto: 0.3334 });
    expect(zonaDeCelda(2, 2)).toEqual({ x: 0.6667, y: 0.6667, ancho: 0.3333, alto: 0.3333 });
  });

  it.each([[-1, 0], [0, 3], [3, 1], [1.5, 1], [Number.NaN, 0], [0, Number.POSITIVE_INFINITY]])('una celda inexistente (%s, %s) no tiene zona', (fila, columna) => {
    expect(zonaDeCelda(fila, columna)).toBeNull();
  });
});

describe('validarFormularioHallazgo', () => {
  const bueno = { fotoId: 'f1', tipo: 'rayon', celda: null, comentario: '' };

  it('foto y tipo válidos bastan (la zona y el comentario son opcionales)', () => {
    expect(validarFormularioHallazgo(bueno)).toEqual({ valido: true, error: null });
  });

  it('sin foto: pide elegir la foto', () => {
    expect(validarFormularioHallazgo({ ...bueno, fotoId: '' })).toEqual({ valido: false, error: 'Elige la foto donde se ve el daño.' });
    expect(validarFormularioHallazgo({ ...bueno, fotoId: null })).toMatchObject({ valido: false });
  });

  it('sin tipo o con un tipo que no es del enum: pide elegir el tipo', () => {
    for (const tipo of ['', null, undefined, 'quemado', 'toString']) {
      expect(validarFormularioHallazgo({ ...bueno, tipo: tipo as never })).toEqual({ valido: false, error: 'Elige el tipo de daño.' });
    }
  });

  it('un comentario de hasta 280 caracteres pasa; uno más largo no, y lo dice', () => {
    expect(LIMITE_COMENTARIO).toBe(280);
    expect(validarFormularioHallazgo({ ...bueno, comentario: 'x'.repeat(280) }).valido).toBe(true);
    expect(validarFormularioHallazgo({ ...bueno, comentario: 'x'.repeat(281) })).toEqual({ valido: false, error: 'El comentario puede tener hasta 280 caracteres.' });
  });

  it('los espacios no cuentan como comentario', () => {
    expect(validarFormularioHallazgo({ ...bueno, comentario: ' '.repeat(400) }).valido).toBe(true);
  });

  it('una celda que no existe es inválida', () => {
    expect(validarFormularioHallazgo({ ...bueno, celda: { fila: 5, columna: 0 } })).toEqual({ valido: false, error: 'Elige la parte de la foto de nuevo.' });
    expect(validarFormularioHallazgo({ ...bueno, celda: { fila: 1, columna: 1 } }).valido).toBe(true);
  });
});

describe('construirEntradaHallazgo', () => {
  it('arma lo que se manda al servidor: foto, tipo, zona de la celda y comentario sin espacios sobrantes', () => {
    expect(construirEntradaHallazgo({ fotoId: 'f1', tipo: 'golpe', celda: { fila: 0, columna: 2 }, comentario: '  Golpe en la puerta  ' })).toEqual({
      fotoId: 'f1',
      tipo: 'golpe',
      zona: { x: 0.6667, y: 0, ancho: 0.3333, alto: 0.3333 },
      comentario: 'Golpe en la puerta',
    });
  });

  it('sin celda no manda zona; sin comentario no manda comentario', () => {
    const e = construirEntradaHallazgo({ fotoId: 'f1', tipo: 'rayon', celda: null, comentario: '   ' });
    expect(e).toEqual({ fotoId: 'f1', tipo: 'rayon' });
    expect(Object.keys(e)).not.toContain('zona');
    expect(Object.keys(e)).not.toContain('comentario');
  });

  it('con un formulario inválido lanza (nunca manda datos a medias)', () => {
    expect(() => construirEntradaHallazgo({ fotoId: '', tipo: 'rayon', celda: null, comentario: '' })).toThrow();
  });
});

describe('esperaParaRenovarUrlMs: la URL firmada dura 180 s y se renueva antes de que venza (sin reloj del teléfono)', () => {
  it('renueva 30 s antes de que expire', () => {
    expect(esperaParaRenovarMs180()).toBe(150_000);
  });

  it('nunca espera menos de 15 s (una URL de vida muy corta no provoca un bucle de peticiones)', () => {
    expect(esperaParaRenovarUrlMs(20)).toBe(15_000);
    expect(esperaParaRenovarUrlMs(1)).toBe(15_000);
  });

  it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY, '180', null, undefined])('un valor raro (%j) usa 60 s', (valor) => {
    expect(esperaParaRenovarUrlMs(valor)).toBe(60_000);
  });
});

function esperaParaRenovarMs180() {
  return esperaParaRenovarUrlMs(180);
}
