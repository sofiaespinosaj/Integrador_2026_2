import { AlmacenFotosMemoria } from '../../inspecciones/testing/repositorio-en-memoria.js';
import { LectorFotosUrlFirmada } from './lector-fotos-url-firmada.js';

// HU15 · T16b · RH15-54, RH15-55. Lee el JPEG de una foto confirmada para mandarlo al detector: pide al almacén PRIVADO de HU13 una URL firmada de
// vida corta (60 s) y la descarga con `fetch` (sin dependencias nuevas). La foto ya está limpia (sin EXIF/GPS) y de lado largo ≤ 1600 px. Cualquier
// fallo sale como un error genérico: ni la URL firmada ni la ruta del objeto (que traerían un token o un id) llegan a un registro o a un mensaje.
const RUTA = '123e4567-e89b-42d3-a456-426614174000/223e4567-e89b-42d3-a456-426614174000.jpg';
const BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

function respuesta(extra: { ok?: boolean; status?: number; longitud?: string | null; cuerpo?: Buffer } = {}) {
  const cuerpo = extra.cuerpo ?? BYTES;
  return {
    ok: extra.ok ?? true,
    status: extra.status ?? 200,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-length' ? (extra.longitud === undefined ? String(cuerpo.length) : extra.longitud) : null) },
    arrayBuffer: async () => cuerpo.buffer.slice(cuerpo.byteOffset, cuerpo.byteOffset + cuerpo.byteLength),
  };
}

function montar(peticion: ReturnType<typeof vi.fn> = vi.fn(async () => respuesta()), maxBytes?: number, timeoutMs?: number) {
  const almacen = new AlmacenFotosMemoria();
  return { almacen, peticion, lector: new LectorFotosUrlFirmada(almacen, peticion as never, maxBytes, timeoutMs) };
}
const mensajeDeError = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error('se esperaba un error');
};

describe('LectorFotosUrlFirmada', () => {
  it('pide una URL firmada de 60 s de ESA ruta y descarga los bytes', async () => {
    const { lector, almacen, peticion } = montar();
    const bytes = await lector.leer(RUTA);
    expect(Buffer.compare(bytes, BYTES)).toBe(0);
    expect(almacen.firmadas).toEqual([{ ruta: RUTA, segundos: 60 }]);
    expect(peticion).toHaveBeenCalledTimes(1);
    expect(peticion.mock.calls[0]![0]).toBe(`https://almacen.prueba/firmada/${RUTA}?vigencia=60`);
  });

  it('no sigue redirecciones (la URL firmada no puede mandarnos a otro sitio) y tiene un tiempo máximo', async () => {
    const { lector, peticion } = montar();
    await lector.leer(RUTA);
    const init = peticion.mock.calls[0]![1] as { redirect?: string; signal?: AbortSignal; method?: string };
    expect(init.redirect).toBe('error');
    expect(init.method).toBe('GET');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('si no se puede firmar, es un error genérico: nada de la ruta ni del almacén', async () => {
    const { lector, almacen } = montar();
    almacen.fallos.firmar = true;
    const mensaje = await mensajeDeError(lector.leer(RUTA));
    expect(mensaje).toBe('FOTO_NO_LEIDA');
    expect(mensaje).not.toContain(RUTA);
  });

  it.each([
    ['404', respuesta({ ok: false, status: 404 })],
    ['500', respuesta({ ok: false, status: 500 })],
  ])('un HTTP %s es un error genérico (sin URL ni ruta)', async (_caso, r) => {
    const { lector } = montar(vi.fn(async () => r));
    const mensaje = await mensajeDeError(lector.leer(RUTA));
    expect(mensaje).toBe('FOTO_NO_LEIDA');
  });

  it('una respuesta que anuncia más de lo permitido se rechaza SIN leerla; y una que lo supera de verdad, también', async () => {
    const leyo = vi.fn();
    const grande = { ...respuesta({ longitud: '9999999' }), arrayBuffer: async () => leyo() };
    expect(await mensajeDeError(montar(vi.fn(async () => grande), 1000).lector.leer(RUTA))).toBe('FOTO_NO_LEIDA');
    expect(leyo).not.toHaveBeenCalled();
    const mentirosa = respuesta({ longitud: null, cuerpo: Buffer.alloc(2000, 1) });
    expect(await mensajeDeError(montar(vi.fn(async () => mentirosa), 1000).lector.leer(RUTA))).toBe('FOTO_NO_LEIDA');
  });

  it('una foto vacía (0 bytes) es un error', async () => {
    const { lector } = montar(vi.fn(async () => respuesta({ cuerpo: Buffer.alloc(0), longitud: '0' })));
    expect(await mensajeDeError(lector.leer(RUTA))).toBe('FOTO_NO_LEIDA');
  });

  it('una red que falla (la excepción trae la URL firmada) sale como error genérico', async () => {
    const { lector } = montar(
      vi.fn(async (url: string) => {
        throw new Error(`fetch failed ${url}`);
      }),
    );
    const mensaje = await mensajeDeError(lector.leer(RUTA));
    expect(mensaje).toBe('FOTO_NO_LEIDA');
    expect(mensaje).not.toContain('almacen.prueba');
  });

  it('pasado el tiempo máximo aborta la descarga y sale como error genérico', async () => {
    const colgada = vi.fn((_url: string, init: { signal: AbortSignal }) => new Promise((_ok, ko) => init.signal.addEventListener('abort', () => ko(new Error('abortado')))));
    const { lector } = montar(colgada as never, undefined, 20);
    expect(await mensajeDeError(lector.leer(RUTA))).toBe('FOTO_NO_LEIDA');
  });

  it('el límite por defecto de tamaño es de 8 MB (una foto de 1600 px pesa unos cientos de KB)', async () => {
    const dentro = respuesta({ cuerpo: Buffer.alloc(8 * 1024 * 1024, 1) });
    expect((await montar(vi.fn(async () => dentro)).lector.leer(RUTA)).length).toBe(8 * 1024 * 1024);
    const fuera = respuesta({ cuerpo: Buffer.alloc(8 * 1024 * 1024 + 1, 1) });
    expect(await mensajeDeError(montar(vi.fn(async () => fuera)).lector.leer(RUTA))).toBe('FOTO_NO_LEIDA');
  });
});
