import { describe, expect, it } from 'vitest';
import { ErrorFotoPerfil, ERRORES_FOTO_PERFIL } from './errores-foto-perfil.js';
import { REGLAS_FOTO_PERFIL, SIN_FOTO, esRolConFoto, usuarioDeRuta } from './reglas-foto-perfil.js';

const U = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const F = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

describe('HU44 · reglas de la foto de perfil', () => {
  it('fija los límites del diseño (2 MB, 200–4096 px, 10 por hora, URLs de 300 y 120 s)', () => {
    expect(REGLAS_FOTO_PERFIL.maxBytes).toBe(2 * 1024 * 1024);
    expect(REGLAS_FOTO_PERFIL.ladoMin).toBe(200);
    expect(REGLAS_FOTO_PERFIL.ladoMax).toBe(4096);
    expect(REGLAS_FOTO_PERFIL.operacionesPorHora).toBe(10);
    expect(REGLAS_FOTO_PERFIL.ventanaMs).toBe(3_600_000);
    expect(REGLAS_FOTO_PERFIL.segundosUrlPropia).toBe(300);
    expect(REGLAS_FOTO_PERFIL.segundosUrlTercero).toBe(120);
  });

  it('solo cliente y conductor tienen foto', () => {
    expect(esRolConFoto('cliente')).toBe(true);
    expect(esRolConFoto('conductor')).toBe(true);
    for (const r of ['admin', 'lavadero', '', 'Cliente', 'cliente ']) expect(esRolConFoto(r)).toBe(false);
  });

  it('SIN_FOTO es la respuesta de «no hay foto» y no se puede modificar', () => {
    expect(SIN_FOTO).toEqual({ tieneFoto: false, url: null, expiraEnSegundos: 0 });
    expect(Object.isFrozen(SIN_FOTO)).toBe(true);
  });

  describe('usuarioDeRuta', () => {
    it('devuelve el user_id de una ruta opaca válida', () => {
      expect(usuarioDeRuta(`${U}/${F}.jpg`)).toBe(U);
      expect(usuarioDeRuta(`${U.toUpperCase()}/${F}.jpg`)).toBe(U);
    });
    it.each([
      ['vacía', ''],
      ['sin carpeta', `${F}.jpg`],
      ['con nombre', `${U}/foto-de-juan.jpg`],
      ['con ../', `${U}/../${F}.jpg`],
      ['otra extensión', `${U}/${F}.png`],
      ['con subcarpeta', `${U}/x/${F}.jpg`],
      ['con espacio', ` ${U}/${F}.jpg`],
    ])('rechaza una ruta %s', (_n, ruta) => {
      expect(usuarioDeRuta(ruta)).toBeNull();
    });
  });
});

describe('HU44 · errores de la foto de perfil', () => {
  it('cada error lleva su código estable, su estado y un mensaje en español', () => {
    for (const [codigo, { estado, mensaje }] of Object.entries(ERRORES_FOTO_PERFIL)) {
      const e = new ErrorFotoPerfil(codigo as keyof typeof ERRORES_FOTO_PERFIL);
      expect(e.getStatus()).toBe(estado);
      expect(e.getResponse()).toEqual({ message: mensaje, code: codigo });
      expect(mensaje).toMatch(/[a-záéíóú]/i);
    }
  });

  it('el extra no puede pisar el mensaje ni el código', () => {
    const e = new ErrorFotoPerfil('DEMASIADAS_OPERACIONES', { esperaSegundos: 30, message: 'x', code: 'y' });
    expect(e.getResponse()).toMatchObject({ esperaSegundos: 30, code: 'DEMASIADAS_OPERACIONES' });
    expect((e.getResponse() as { message: string }).message).toBe(ERRORES_FOTO_PERFIL.DEMASIADAS_OPERACIONES.mensaje);
  });

  it('los estados HTTP son los del contrato (400/413/422/429/503/403)', () => {
    expect(ERRORES_FOTO_PERFIL.FOTO_NO_ES_JPEG.estado).toBe(400);
    expect(ERRORES_FOTO_PERFIL.FOTO_MUY_GRANDE.estado).toBe(413);
    for (const c of ['FOTO_GIRADA', 'FOTO_FUERA_DE_LIMITES', 'FOTO_ILEGIBLE'] as const) expect(ERRORES_FOTO_PERFIL[c].estado).toBe(422);
    expect(ERRORES_FOTO_PERFIL.DEMASIADAS_OPERACIONES.estado).toBe(429);
    expect(ERRORES_FOTO_PERFIL.ALMACENAMIENTO_NO_DISPONIBLE.estado).toBe(503);
    expect(ERRORES_FOTO_PERFIL.PROHIBIDO.estado).toBe(403);
  });
});
