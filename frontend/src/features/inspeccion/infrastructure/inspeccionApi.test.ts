import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { ErrorInspeccionApp, inspeccionApi } from './inspeccionApi';

vi.mock('@/core/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}));
vi.mock('axios', () => ({
  isAxiosError: (e: unknown) => typeof e === 'object' && e !== null && (e as { isAxiosError?: boolean }).isAxiosError === true,
}));

// HU13 · T41 · RF-46. Cliente HTTP de la inspección: rutas, multipart con la claveToma, y errores traducidos a ErrorInspeccionApp
// (mensaje en español, status, code, espera y faltantes). Nunca deja pasar el error crudo.
const S = 'srv-1';
const respuesta = (status: number, data: unknown) => ({ isAxiosError: true, response: { status, data }, message: 'Request failed' });
const sinRespuesta = (code?: string) => ({ isAxiosError: true, code, message: 'Network Error' });

beforeEach(() => vi.clearAllMocks());

describe('rutas', () => {
  it('obtener y abrir', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { servicioId: S } });
    vi.mocked(api.post).mockResolvedValue({ data: { servicioId: S } });
    expect(await inspeccionApi.obtener(S)).toEqual({ servicioId: S });
    expect(api.get).toHaveBeenCalledWith(`/servicios/${S}/inspeccion`);
    await inspeccionApi.abrir(S);
    expect(api.post).toHaveBeenCalledWith(`/servicios/${S}/inspeccion`, {});
  });

  it('confirmar manda aceptoAdvertencias solo como true explícito', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { foto: { id: 'f1' } } });
    await inspeccionApi.confirmar(S, 'f1', false);
    await inspeccionApi.confirmar(S, 'f1', true);
    expect(vi.mocked(api.post).mock.calls[0]).toEqual([`/servicios/${S}/inspeccion/fotos/f1/confirmar`, { aceptoAdvertencias: false }]);
    expect(vi.mocked(api.post).mock.calls[1]).toEqual([`/servicios/${S}/inspeccion/fotos/f1/confirmar`, { aceptoAdvertencias: true }]);
  });

  it('descartar, cerrar, url e iniciar', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    vi.mocked(api.get).mockResolvedValue({ data: { url: 'https://x', expiraEnSegundos: 180 } });
    await inspeccionApi.descartar(S, 'f1');
    await inspeccionApi.cerrar(S);
    await inspeccionApi.iniciar(S);
    expect(api.post).toHaveBeenCalledWith(`/servicios/${S}/inspeccion/fotos/f1/descartar`, {});
    expect(api.post).toHaveBeenCalledWith(`/servicios/${S}/inspeccion/cerrar`, {});
    expect(api.post).toHaveBeenCalledWith(`/servicios/${S}/transicion`, { estadoEsperado: 'en_camino_recogida', estadoDestino: 'inspeccion_inicial' });
    expect(await inspeccionApi.url(S, 'f1')).toEqual({ url: 'https://x', expiraEnSegundos: 180 });
    expect(api.get).toHaveBeenCalledWith(`/servicios/${S}/inspeccion/fotos/f1/url`);
  });
});

describe('subir', () => {
  it('manda multipart con el archivo, el ángulo y la claveToma, con espera larga y sin transformar el cuerpo', async () => {
    vi.mocked(api.post).mockResolvedValue({ status: 201, data: { foto: { id: 'f1', repetida: false } } });
    const r = await inspeccionApi.subir(S, { uri: 'file:///tmp/a.jpg', angulo: 'frontal', claveToma: 'k-1' });
    expect(r).toEqual({ foto: { id: 'f1', repetida: false }, nueva: true });
    const [ruta, cuerpo, opciones] = vi.mocked(api.post).mock.calls[0] as [string, FormData, Record<string, unknown>];
    expect(ruta).toBe(`/servicios/${S}/inspeccion/fotos`);
    expect(cuerpo).toBeInstanceOf(FormData);
    expect(cuerpo.get('angulo')).toBe('frontal');
    expect(cuerpo.get('claveToma')).toBe('k-1');
    expect((opciones.headers as Record<string, string>)['Content-Type']).toBe('multipart/form-data');
    expect(opciones.timeout).toBe(60_000);
    expect(typeof opciones.transformRequest).toBe('function');
  });

  it('un 200 es el reintento de una subida ya guardada: nueva = false', async () => {
    vi.mocked(api.post).mockResolvedValue({ status: 200, data: { foto: { id: 'f1', repetida: true } } });
    expect((await inspeccionApi.subir(S, { uri: 'u', angulo: 'frontal', claveToma: 'k' })).nueva).toBe(false);
  });
});

describe('errores', () => {
  const atrapar = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      return e as ErrorInspeccionApp;
    }
    throw new Error('Se esperaba un error');
  };

  it('toma el code y el mensaje del backend y los vuelve ErrorInspeccionApp', async () => {
    vi.mocked(api.post).mockRejectedValue(respuesta(409, { statusCode: 409, message: 'x', code: 'FALTAN_OBLIGATORIOS', faltan: ['trasera', 'tablero'] }));
    const e = await atrapar(inspeccionApi.cerrar(S));
    expect(e).toBeInstanceOf(ErrorInspeccionApp);
    expect(e).toMatchObject({ status: 409, code: 'FALTAN_OBLIGATORIOS', faltan: ['trasera', 'tablero'], hayRespuesta: true });
    expect(e.message).toBe('Faltan fotos obligatorias por confirmar.');
  });

  it('el 429 trae la espera, también de la cabecera Retry-After', async () => {
    vi.mocked(api.post).mockRejectedValue(respuesta(429, { statusCode: 429, message: 'x', code: 'DEMASIADAS_SUBIDAS', esperaSegundos: 12 }));
    const e = await atrapar(inspeccionApi.subir(S, { uri: 'u', angulo: 'frontal', claveToma: 'k' }));
    expect(e).toMatchObject({ status: 429, code: 'DEMASIADAS_SUBIDAS', esperaSegundos: 12 });
  });

  it('sin respuesta (red caída): SIN_CONEXION, sin status, y se puede reintentar', async () => {
    vi.mocked(api.post).mockRejectedValue(sinRespuesta('ERR_NETWORK'));
    const e = await atrapar(inspeccionApi.subir(S, { uri: 'u', angulo: 'frontal', claveToma: 'k' }));
    expect(e).toMatchObject({ code: 'SIN_CONEXION', status: undefined, hayRespuesta: false });
    expect(e.message).toMatch(/conexión/i);
  });

  it('tiempo agotado (ECONNABORTED): TIEMPO_AGOTADO', async () => {
    vi.mocked(api.post).mockRejectedValue(sinRespuesta('ECONNABORTED'));
    expect(await atrapar(inspeccionApi.subir(S, { uri: 'u', angulo: 'frontal', claveToma: 'k' }))).toMatchObject({ code: 'TIEMPO_AGOTADO', hayRespuesta: false });
  });

  it('una respuesta sin code (401, 400 de validación) cae en el mensaje del backend o en uno genérico, nunca en crudo', async () => {
    vi.mocked(api.get).mockRejectedValue(respuesta(400, { statusCode: 400, message: 'Identificador no válido' }));
    const e = await atrapar(inspeccionApi.obtener(S));
    expect(e).toMatchObject({ status: 400, code: 'SIN_CODIGO', hayRespuesta: true });
    expect(e.message).toBe('Identificador no válido');
    vi.mocked(api.get).mockRejectedValue(respuesta(500, '<html>boom</html>'));
    expect((await atrapar(inspeccionApi.obtener(S))).message).toBe('No pudimos completar la operación. Intenta de nuevo.');
  });

  it('un error que no es de red ni de HTTP también se traduce, sin filtrar su texto', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('TypeError raro de la librería'));
    const e = await atrapar(inspeccionApi.obtener(S));
    expect(e).toBeInstanceOf(ErrorInspeccionApp);
    expect(e.message).not.toMatch(/TypeError/);
  });

  it('el mensaje es siempre el del catálogo en español para un code conocido, aunque el backend mande otro texto', async () => {
    vi.mocked(api.post).mockRejectedValue(respuesta(409, { statusCode: 409, message: 'Texto en inglés', code: 'FOTO_YA_CONFIRMADA' }));
    const e = await atrapar(inspeccionApi.descartar(S, 'f1'));
    expect(e.message).not.toBe('Texto en inglés');
    expect(e.message).toMatch(/confirmada/i);
  });
});
