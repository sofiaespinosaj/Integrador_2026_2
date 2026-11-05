import { describe, expect, it } from 'vitest';
import { ESTADO_INICIAL, imagenAMostrar, puedeCambiar, puedeQuitar, reducirFoto, type EstadoFoto } from './estadoFoto';
import { nombreCompleto } from './nombre';
import { recorteCentralCuadrado } from './recorte';

const LISTA: EstadoFoto = { fase: 'lista', url: 'https://x/firmada', previa: null, error: null };
const SIN_FOTO: EstadoFoto = { fase: 'lista', url: null, previa: null, error: null };

describe('HU44 · reducirFoto', () => {
  it('arranca cargando, sin foto ni error', () => {
    expect(ESTADO_INICIAL).toEqual({ fase: 'cargando', url: null, previa: null, error: null });
  });

  it('cargar_ok con foto → lista con su URL; sin foto → lista sin URL (iniciales)', () => {
    expect(reducirFoto(ESTADO_INICIAL, { tipo: 'cargar_ok', foto: { tieneFoto: true, url: 'https://x/a' } }).url).toBe('https://x/a');
    expect(reducirFoto(ESTADO_INICIAL, { tipo: 'cargar_ok', foto: { tieneFoto: false, url: null } })).toEqual(SIN_FOTO);
  });

  it('una respuesta con tieneFoto pero sin URL no inventa una foto', () => {
    expect(reducirFoto(ESTADO_INICIAL, { tipo: 'cargar_ok', foto: { tieneFoto: true, url: null } }).url).toBeNull();
    expect(reducirFoto(ESTADO_INICIAL, { tipo: 'cargar_ok', foto: { tieneFoto: true, url: '' } }).url).toBeNull();
  });

  it('cargar_error sin foto previa → error_carga (iniciales, toque reintenta); con foto previa → la conserva (B3, B12)', () => {
    expect(reducirFoto(ESTADO_INICIAL, { tipo: 'cargar_error' }).fase).toBe('error_carga');
    expect(reducirFoto(LISTA, { tipo: 'cargar_error' })).toMatchObject({ fase: 'lista', url: LISTA.url });
  });

  it('recargar con datos ya cargados no parpadea (sigue lista)', () => {
    expect(reducirFoto(LISTA, { tipo: 'cargar_inicio' })).toBe(LISTA);
    expect(reducirFoto({ ...SIN_FOTO, fase: 'error_carga' }, { tipo: 'cargar_inicio' }).fase).toBe('cargando');
  });

  describe('subir', () => {
    it('subir_inicio muestra la foto elegida atenuada y bloquea otro cambio (RF-02.4, RF-02.8)', () => {
      const s = reducirFoto(LISTA, { tipo: 'subir_inicio', previa: 'file:///nueva.jpg' });
      expect(s).toMatchObject({ fase: 'subiendo', previa: 'file:///nueva.jpg', url: LISTA.url });
      expect(imagenAMostrar(s)).toBe('file:///nueva.jpg');
      expect(puedeCambiar(s)).toBe(false);
      expect(reducirFoto(s, { tipo: 'subir_inicio', previa: 'file:///otra.jpg' })).toBe(s);
    });
    it('subir_ok muestra la foto que devuelve el servidor y limpia la previa (RF-02.5)', () => {
      const s = reducirFoto(reducirFoto(LISTA, { tipo: 'subir_inicio', previa: 'file:///n.jpg' }), {
        tipo: 'subir_ok',
        foto: { tieneFoto: true, url: 'https://x/nueva' },
      });
      expect(s).toEqual({ fase: 'lista', url: 'https://x/nueva', previa: null, error: null });
    });
    it('subir_error vuelve a la foto anterior con un mensaje (RF-02.6, B2)', () => {
      const s = reducirFoto(reducirFoto(LISTA, { tipo: 'subir_inicio', previa: 'file:///n.jpg' }), { tipo: 'subir_error', mensaje: 'No pudimos guardar tu foto.' });
      expect(s).toEqual({ fase: 'lista', url: LISTA.url, previa: null, error: 'No pudimos guardar tu foto.' });
      expect(imagenAMostrar(s)).toBe(LISTA.url);
    });
    it('un fallo sin foto anterior vuelve a las iniciales', () => {
      const s = reducirFoto(reducirFoto(SIN_FOTO, { tipo: 'subir_inicio', previa: 'file:///n.jpg' }), { tipo: 'subir_error', mensaje: 'x' });
      expect(imagenAMostrar(s)).toBeNull();
    });
  });

  describe('quitar', () => {
    it('solo se puede quitar con foto y sin operación en curso', () => {
      expect(puedeQuitar(LISTA)).toBe(true);
      expect(puedeQuitar(SIN_FOTO)).toBe(false);
      expect(puedeQuitar(ESTADO_INICIAL)).toBe(false);
      expect(puedeQuitar({ ...LISTA, fase: 'subiendo' })).toBe(false);
      expect(puedeQuitar({ ...LISTA, fase: 'quitando' })).toBe(false);
    });
    it('quitar_inicio bloquea otros cambios; quitar_ok deja iniciales de inmediato (RF-13.5)', () => {
      const q = reducirFoto(LISTA, { tipo: 'quitar_inicio' });
      expect(q.fase).toBe('quitando');
      expect(puedeCambiar(q)).toBe(false);
      expect(reducirFoto(q, { tipo: 'subir_inicio', previa: 'file:///n.jpg' })).toBe(q);
      expect(reducirFoto(q, { tipo: 'quitar_ok' })).toEqual(SIN_FOTO);
    });
    it('quitar_error conserva la foto y avisa (RF-13.6, B20)', () => {
      const s = reducirFoto(reducirFoto(LISTA, { tipo: 'quitar_inicio' }), { tipo: 'quitar_error', mensaje: 'Sin conexión.' });
      expect(s).toEqual({ fase: 'lista', url: LISTA.url, previa: null, error: 'Sin conexión.' });
    });
  });

  it('una carga tardía no pisa una subida o un borrado en curso', () => {
    const subiendo = reducirFoto(LISTA, { tipo: 'subir_inicio', previa: 'file:///n.jpg' });
    expect(reducirFoto(subiendo, { tipo: 'cargar_ok', foto: { tieneFoto: false, url: null } })).toBe(subiendo);
    expect(reducirFoto(subiendo, { tipo: 'cargar_error' })).toBe(subiendo);
    const quitando = reducirFoto(LISTA, { tipo: 'quitar_inicio' });
    expect(reducirFoto(quitando, { tipo: 'cargar_ok', foto: { tieneFoto: true, url: 'https://x/vieja' } })).toBe(quitando);
  });

  it('descartar_error limpia el mensaje', () => {
    expect(reducirFoto({ ...LISTA, error: 'x' }, { tipo: 'descartar_error' }).error).toBeNull();
  });

  it('no muta el estado anterior', () => {
    const antes = JSON.stringify(LISTA);
    reducirFoto(LISTA, { tipo: 'subir_inicio', previa: 'file:///n.jpg' });
    reducirFoto(LISTA, { tipo: 'quitar_ok' });
    expect(JSON.stringify(LISTA)).toBe(antes);
  });
});

describe('HU44 · nombreCompleto', () => {
  it.each([
    ['María José', 'Pérez Gómez', 'María José Pérez Gómez'],
    ['  Ana ', ' Ruiz  ', 'Ana Ruiz'],
    ['Ana', '', 'Ana'],
    ['', 'Ruiz', 'Ruiz'],
    [null, undefined, ''],
    ['   ', '   ', ''],
    ['Juan   Carlos', 'López', 'Juan Carlos López'],
  ])('«%s» + «%s» → «%s»', (n, a, esperado) => {
    expect(nombreCompleto(n as string | null, a as string | undefined)).toBe(esperado);
  });
});

describe('HU44 · recorteCentralCuadrado (R-13)', () => {
  it('ya cuadrada → null (con 1 px de tolerancia)', () => {
    expect(recorteCentralCuadrado(800, 800)).toBeNull();
    expect(recorteCentralCuadrado(800, 801)).toBeNull();
    expect(recorteCentralCuadrado(801, 800)).toBeNull();
  });
  it('horizontal → recorta a la altura, centrada en X', () => {
    expect(recorteCentralCuadrado(4000, 3000)).toEqual({ originX: 500, originY: 0, width: 3000, height: 3000 });
  });
  it('vertical → recorta al ancho, centrada en Y', () => {
    expect(recorteCentralCuadrado(3000, 4000)).toEqual({ originX: 0, originY: 500, width: 3000, height: 3000 });
  });
  it('dimensiones impares o con decimales', () => {
    expect(recorteCentralCuadrado(1001, 600)).toEqual({ originX: 200, originY: 0, width: 600, height: 600 });
    expect(recorteCentralCuadrado(1000.7, 600.2)).toEqual({ originX: 200, originY: 0, width: 600, height: 600 });
  });
  it.each([[0, 100], [100, 0], [-5, 100], [Number.NaN, 100], [100, Number.POSITIVE_INFINITY]])('dimensiones no válidas (%s, %s) → null, sin inventar un recorte', (a, h) => {
    expect(recorteCentralCuadrado(a, h)).toBeNull();
  });
  it('el recorte nunca se sale de la imagen', () => {
    for (const [a, h] of [[1920, 1080], [1080, 1920], [4032, 3024], [3024, 4032], [999, 5]]) {
      const r = recorteCentralCuadrado(a, h)!;
      expect(r.originX + r.width).toBeLessThanOrEqual(a);
      expect(r.originY + r.height).toBeLessThanOrEqual(h);
      expect(r.width).toBe(r.height);
    }
  });
});
