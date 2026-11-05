import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import { SupabaseAlmacenFotosPerfil } from './supabase-almacen-fotos-perfil.js';

// HU44 · T-06 · RF-03. Almacén sobre Supabase Storage con la llave de servicio, en el bucket PRIVADO perfiles-fotos. Las rutas son
// opacas (<user_id>/<uuid>.jpg): el adaptador lo EXIGE; una ruta con «../» o de otro usuario no llega nunca a Storage.
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'llave-de-servicio-de-prueba'),
} as unknown as ConfigService;

const USUARIO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OBJETO = '33333333-3333-4333-8333-333333333333';
const OTRO = '44444444-4444-4444-8444-444444444444';
const RUTA = `${USUARIO}/${OBJETO}.jpg`;

type Respuestas = { upload?: unknown; remove?: unknown; sign?: unknown; list?: unknown };

function crear(r: Respuestas = {}) {
  const upload = vi.fn(async () => ({ data: { path: RUTA }, error: null, ...(r.upload as object) }));
  const remove = vi.fn(async (_rutas: string[]) => ({ data: [], error: null, ...(r.remove as object) }));
  const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: `https://x.supabase.test/sign/perfiles-fotos/${RUTA}?token=t` }, error: null, ...(r.sign as object) }));
  const list = vi.fn(async (_c: string, _o?: { limit: number; offset: number }) => ({ data: [] as Array<{ name: string }>, error: null, ...(r.list as object) }));
  const from = vi.fn((_bucket: string) => ({ upload, remove, createSignedUrl, list }));
  vi.mocked(createClient).mockReturnValue({ storage: { from } } as never);
  return { almacen: new SupabaseAlmacenFotosPerfil(config), from, upload, remove, createSignedUrl, list };
}
const fallo = async (p: Promise<unknown>): Promise<ErrorFotoPerfil> => {
  try {
    await p;
  } catch (e) {
    return e as ErrorFotoPerfil;
  }
  throw new Error('Se esperaba un error');
};
const code = (e: ErrorFotoPerfil) => (e.getResponse() as { code: string }).code;

describe('SupabaseAlmacenFotosPerfil', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    vi.restoreAllMocks();
  });

  it('se conecta con la URL y la LLAVE DE SERVICIO, sin guardar sesión', () => {
    crear();
    expect(createClient).toHaveBeenCalledWith('https://x.supabase.test', 'llave-de-servicio-de-prueba', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  });

  it('todo ocurre en el bucket PRIVADO perfiles-fotos (y solo en ese)', async () => {
    const { almacen, from } = crear();
    await almacen.subir(RUTA, Buffer.from([1]));
    await almacen.borrarRuta(RUTA);
    await almacen.firmar(RUTA, 120);
    await almacen.borrarTodasMenos(USUARIO, null);
    expect(new Set(from.mock.calls.map((c) => c[0]))).toEqual(new Set(['perfiles-fotos']));
  });

  describe('subir', () => {
    it('sube como image/jpeg y NUNCA sobrescribe', async () => {
      const { almacen, upload } = crear();
      const bytes = Buffer.from([1, 2, 3]);
      await almacen.subir(RUTA, bytes);
      expect(upload).toHaveBeenCalledWith(RUTA, bytes, { contentType: 'image/jpeg', upsert: false });
    });
    it('un error de Storage sale como 503 sin detalles', async () => {
      const { almacen } = crear({ upload: { data: null, error: { message: 'bucket perfiles-fotos ruta secreta', statusCode: '500' } } });
      const e = await fallo(almacen.subir(RUTA, Buffer.from([1])));
      expect(code(e)).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
      expect(e.getStatus()).toBe(503);
      expect(JSON.stringify(e.getResponse())).not.toContain('secreta');
    });
    it('una excepción (red caída) también es 503', async () => {
      const { almacen, upload } = crear();
      upload.mockRejectedValueOnce(new Error('ECONNRESET'));
      expect(code(await fallo(almacen.subir(RUTA, Buffer.from([1]))))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    });
  });

  describe('rutas', () => {
    it.each([
      ['con ../', `${USUARIO}/../${OBJETO}.jpg`],
      ['con nombre', `${USUARIO}/juan-perez.jpg`],
      ['sin carpeta', `${OBJETO}.jpg`],
      ['con subcarpeta', `${USUARIO}/x/${OBJETO}.jpg`],
      ['otra extensión', `${USUARIO}/${OBJETO}.png`],
      ['vacía', ''],
    ])('rechaza una ruta %s sin tocar Storage', async (_n, ruta) => {
      const { almacen, upload, remove, createSignedUrl } = crear();
      await fallo(almacen.subir(ruta, Buffer.from([1])));
      await fallo(almacen.borrarRuta(ruta));
      await fallo(almacen.firmar(ruta, 120));
      expect(upload).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
      expect(createSignedUrl).not.toHaveBeenCalled();
    });
  });

  describe('firmar', () => {
    it('pide una URL firmada con los segundos indicados y la devuelve', async () => {
      const { almacen, createSignedUrl } = crear();
      const url = await almacen.firmar(RUTA, 120);
      expect(createSignedUrl).toHaveBeenCalledWith(RUTA, 120);
      expect(url).toContain('token=t');
    });
    it.each([0, -1, 1.5, Number.NaN])('rechaza %s segundos sin llamar a Storage', async (s) => {
      const { almacen, createSignedUrl } = crear();
      await fallo(almacen.firmar(RUTA, s));
      expect(createSignedUrl).not.toHaveBeenCalled();
    });
    it('sin URL en la respuesta → 503', async () => {
      const { almacen } = crear({ sign: { data: { signedUrl: '' } } });
      expect(code(await fallo(almacen.firmar(RUTA, 120)))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    });
  });

  describe('borrarTodasMenos', () => {
    it('lista la carpeta del usuario y borra todo, sin depender de la base', async () => {
      const { almacen, list, remove } = crear({ list: { data: [{ name: `${OBJETO}.jpg` }, { name: `${OTRO}.jpg` }] } });
      await almacen.borrarTodasMenos(USUARIO, null);
      expect(list).toHaveBeenCalledWith(USUARIO, { limit: 100, offset: 0 });
      expect(remove).toHaveBeenCalledWith([`${USUARIO}/${OBJETO}.jpg`, `${USUARIO}/${OTRO}.jpg`]);
    });
    it('conserva la ruta vigente', async () => {
      const { almacen, remove } = crear({ list: { data: [{ name: `${OBJETO}.jpg` }, { name: `${OTRO}.jpg` }] } });
      await almacen.borrarTodasMenos(USUARIO, RUTA);
      expect(remove).toHaveBeenCalledWith([`${USUARIO}/${OTRO}.jpg`]);
    });
    it('sin objetos (o solo la vigente) no llama a remove y no falla (idempotente)', async () => {
      const a = crear();
      await expect(a.almacen.borrarTodasMenos(USUARIO, null)).resolves.toBeUndefined();
      expect(a.remove).not.toHaveBeenCalled();
      const b = crear({ list: { data: [{ name: `${OBJETO}.jpg` }] } });
      await b.almacen.borrarTodasMenos(USUARIO, RUTA);
      expect(b.remove).not.toHaveBeenCalled();
    });
    it('recorre varias páginas de 100', async () => {
      const { almacen, list, remove } = crear();
      const nombre = (i: number) => `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000.jpg`;
      list.mockResolvedValueOnce({ data: Array.from({ length: 100 }, (_, i) => ({ name: nombre(i) })), error: null });
      list.mockResolvedValueOnce({ data: [{ name: nombre(100) }], error: null });
      await almacen.borrarTodasMenos(USUARIO, null);
      expect(list).toHaveBeenNthCalledWith(2, USUARIO, { limit: 100, offset: 100 });
      expect((remove.mock.calls[0][0] as string[]).length).toBe(101);
    });
    it('un error al listar o al borrar sale como 503', async () => {
      const a = crear({ list: { data: null, error: { statusCode: '500' } } });
      expect(code(await fallo(a.almacen.borrarTodasMenos(USUARIO, null)))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
      const b = crear({ list: { data: [{ name: `${OBJETO}.jpg` }] }, remove: { error: { statusCode: '500' } } });
      expect(code(await fallo(b.almacen.borrarTodasMenos(USUARIO, null)))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    });
    it('rechaza un user_id que no es UUID o una ruta vigente de OTRO usuario sin tocar Storage', async () => {
      const { almacen, list, remove } = crear();
      await fallo(almacen.borrarTodasMenos('../otro', null));
      await fallo(almacen.borrarTodasMenos(OTRO, RUTA));
      expect(list).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    });
  });

  it('el registro no incluye rutas, ids ni el mensaje de Storage', async () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { almacen } = crear({ upload: { data: null, error: { message: `no se pudo ${RUTA}`, statusCode: '500' } } });
    await fallo(almacen.subir(RUTA, Buffer.from([1])));
    const texto = registro.mock.calls.map((c) => String(c[0])).join(' ');
    expect(texto).toContain('subir');
    expect(texto).not.toContain(USUARIO);
    expect(texto).not.toContain(OBJETO);
    expect(texto).not.toContain('no se pudo');
  });
});
