import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { ErrorInspeccion } from '../application/errores-inspeccion.js';
import { SupabaseAlmacenFotos } from './supabase-almacen-fotos.js';

// HU13 · T28 · RF-33…RF-36. Almacén sobre Supabase Storage con la llave de servicio, en el bucket PRIVADO inspecciones-fotos. Las
// rutas son opacas (uuid/uuid.jpg): el adaptador lo EXIGE, así una ruta con una placa o con «../» no llega nunca a Storage.
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'llave-de-servicio-de-prueba'),
} as unknown as ConfigService;

const INSPECCION = '22222222-2222-4222-8222-222222222222';
const OBJETO = '33333333-3333-4333-8333-333333333333';
const RUTA = `${INSPECCION}/${OBJETO}.jpg`;

function crear(respuestas: { upload?: unknown; remove?: unknown; sign?: unknown } = {}) {
  const upload = vi.fn(async () => ({ data: { path: RUTA }, error: null, ...(respuestas.upload as object) }));
  const remove = vi.fn(async () => ({ data: [], error: null, ...(respuestas.remove as object) }));
  const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: `https://x.supabase.test/storage/v1/object/sign/inspecciones-fotos/${RUTA}?token=t` }, error: null, ...(respuestas.sign as object) }));
  const from = vi.fn((_bucket: string) => ({ upload, remove, createSignedUrl }));
  vi.mocked(createClient).mockReturnValue({ storage: { from } } as never);
  return { almacen: new SupabaseAlmacenFotos(config), from, upload, remove, createSignedUrl };
}
const fallo = async (p: Promise<unknown>): Promise<ErrorInspeccion> => {
  try {
    await p;
  } catch (e) {
    return e as ErrorInspeccion;
  }
  throw new Error('Se esperaba un error');
};
const code = (e: ErrorInspeccion) => (e.getResponse() as { code: string }).code;

describe('SupabaseAlmacenFotos', () => {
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

  it('todo ocurre en el bucket PRIVADO inspecciones-fotos', async () => {
    const { almacen, from } = crear();
    await almacen.subir(RUTA, Buffer.from([1]));
    await almacen.borrar(RUTA);
    await almacen.firmar(RUTA, 180);
    expect(from.mock.calls.map((c) => c[0])).toEqual(['inspecciones-fotos', 'inspecciones-fotos', 'inspecciones-fotos']);
  });

  describe('subir', () => {
    it('sube los bytes como image/jpeg y NUNCA sobrescribe (la evidencia no se reemplaza)', async () => {
      const { almacen, upload } = crear();
      const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
      await almacen.subir(RUTA, bytes);
      expect(upload).toHaveBeenCalledWith(RUTA, bytes, { contentType: 'image/jpeg', upsert: false });
    });

    it('un error de Storage → 503 ALMACENAMIENTO_NO_DISPONIBLE', async () => {
      const { almacen } = crear({ upload: { data: null, error: { message: 'Bucket not found', statusCode: '404' } } });
      const e = await fallo(almacen.subir(RUTA, Buffer.from([1])));
      expect([e.getStatus(), code(e)]).toEqual([503, 'ALMACENAMIENTO_NO_DISPONIBLE']);
    });

    it('si el objeto ya existe (409 de Storage) también es un 503, no se pisa', async () => {
      const { almacen } = crear({ upload: { data: null, error: { message: 'The resource already exists', statusCode: '409' } } });
      expect(code(await fallo(almacen.subir(RUTA, Buffer.from([1]))))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    });

    it('si Storage lanza una excepción (red caída), también 503', async () => {
      const { almacen, upload } = crear();
      upload.mockRejectedValueOnce(new Error('fetch failed'));
      expect(code(await fallo(almacen.subir(RUTA, Buffer.from([1]))))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    });
  });

  describe('borrar', () => {
    it('borra exactamente ese objeto', async () => {
      const { almacen, remove } = crear();
      await almacen.borrar(RUTA);
      expect(remove).toHaveBeenCalledWith([RUTA]);
    });
    it('un error de Storage → 503 (el caso de uso lo registra como huérfano pendiente)', async () => {
      const { almacen } = crear({ remove: { data: null, error: { message: 'x', statusCode: '500' } } });
      expect(code(await fallo(almacen.borrar(RUTA)))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    });
  });

  describe('firmar', () => {
    it('pide la URL con la vigencia indicada y la devuelve', async () => {
      const { almacen, createSignedUrl } = crear();
      const url = await almacen.firmar(RUTA, 180);
      expect(createSignedUrl).toHaveBeenCalledWith(RUTA, 180);
      expect(url).toContain('token=');
    });
    it.each([
      ['un error de Storage', { data: null, error: { message: 'x', statusCode: '400' } }],
      ['una respuesta sin URL', { data: {}, error: null }],
      ['una respuesta vacía', { data: null, error: null }],
      ['una URL que no es texto', { data: { signedUrl: 42 }, error: null }],
    ])('%s → 503', async (_n, sign) => {
      const { almacen } = crear({ sign });
      expect(code(await fallo(almacen.firmar(RUTA, 180)))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    });
    it.each([0, -1, 3.5, Number.NaN])('una vigencia no válida (%s) no llega a Storage', async (segundos) => {
      const { almacen, createSignedUrl } = crear();
      await fallo(almacen.firmar(RUTA, segundos));
      expect(createSignedUrl).not.toHaveBeenCalled();
    });
  });

  describe('rutas opacas', () => {
    const malas = [
      '',
      'ABC123/placa.jpg',
      `${INSPECCION}/frontal.jpg`,
      `${INSPECCION}/${OBJETO}.png`,
      `${INSPECCION}/${OBJETO}.jpg/extra`,
      `../${INSPECCION}/${OBJETO}.jpg`,
      `${INSPECCION}/../${OBJETO}.jpg`,
      `/${INSPECCION}/${OBJETO}.jpg`,
      `${INSPECCION}//${OBJETO}.jpg`,
      `${INSPECCION}/${OBJETO}.jpg `,
      `otro-bucket/${INSPECCION}/${OBJETO}.jpg`,
      'insp-1/obj-1.jpg',
    ];
    it.each(malas.map((m) => [m]))('la ruta «%s» se rechaza ANTES de llegar a Storage (subir, borrar y firmar)', async (ruta) => {
      const { almacen, upload, remove, createSignedUrl } = crear();
      for (const operacion of [() => almacen.subir(ruta, Buffer.from([1])), () => almacen.borrar(ruta), () => almacen.firmar(ruta, 180)]) {
        const e = await fallo(operacion());
        expect(e).toBeInstanceOf(ErrorInspeccion);
        expect(e.getStatus()).toBe(503);
      }
      expect(upload).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
      expect(createSignedUrl).not.toHaveBeenCalled();
    });

    it('acepta la ruta con las mayúsculas del UUID', async () => {
      const { almacen, upload } = crear();
      await almacen.subir(`${INSPECCION.toUpperCase()}/${OBJETO.toUpperCase()}.jpg`, Buffer.from([1]));
      expect(upload).toHaveBeenCalledTimes(1);
    });
  });

  describe('privacidad', () => {
    it('no filtra el mensaje de Storage ni la ruta en la respuesta', async () => {
      const { almacen } = crear({ upload: { data: null, error: { message: `Object ${RUTA} exploded`, statusCode: '500' } } });
      const e = await fallo(almacen.subir(RUTA, Buffer.from([1])));
      expect(JSON.stringify(e.getResponse())).not.toMatch(/exploded|jpg|2222|3333/);
    });

    it('lo que registra es solo la operación y el estado HTTP: nunca el mensaje ni la ruta', async () => {
      const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const { almacen } = crear({ upload: { data: null, error: { message: `Object ${RUTA} exploded`, statusCode: '500' } } });
      await fallo(almacen.subir(RUTA, Buffer.from([1])));
      const texto = error.mock.calls.map((c) => String(c[0])).join(' ');
      expect(texto).toContain('500');
      expect(texto).not.toMatch(/exploded|jpg|2222|3333|Object/);
    });
  });
});
