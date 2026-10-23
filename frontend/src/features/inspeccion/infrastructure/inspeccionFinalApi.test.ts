import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { ErrorInspeccionApp, inspeccionFinalApi } from './inspeccionFinalApi';

vi.mock('@/core/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}));
vi.mock('axios', () => ({
  isAxiosError: (e: unknown) => typeof e === 'object' && e !== null && (e as { isAxiosError?: boolean }).isAxiosError === true,
}));

// HU18 · T29 · RH18-06, RH18-95. Cliente HTTP de la inspección FINAL: rutas propias (servicios/:id/inspeccion-final), multipart con la
// claveToma y errores traducidos a ErrorInspeccionApp (mensaje en español, status, code). Nunca deja pasar el error crudo.
const S = 'srv-1';
const BASE = `/servicios/${S}/inspeccion-final`;
const respuesta = (status: number, data: unknown) => ({ isAxiosError: true, response: { status, data }, message: 'Request failed' });
const sinRespuesta = (code?: string) => ({ isAxiosError: true, code, message: 'Network Error' });

beforeEach(() => vi.clearAllMocks());

describe('rutas', () => {
  it('obtener y abrir', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { servicioId: S } });
    vi.mocked(api.post).mockResolvedValue({ data: { servicioId: S } });
    expect(await inspeccionFinalApi.obtener(S)).toEqual({ servicioId: S });
    expect(api.get).toHaveBeenCalledWith(BASE);
    await inspeccionFinalApi.abrir(S);
    expect(api.post).toHaveBeenCalledWith(BASE, {});
  });

  it('confirmar manda aceptoAdvertencias solo como true explícito; descartar y url con la ruta de la final', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { foto: { id: 'f1' } } });
    vi.mocked(api.get).mockResolvedValue({ data: { url: 'https://x', expiraEnSegundos: 180 } });
    await inspeccionFinalApi.confirmar(S, 'f1', false);
    await inspeccionFinalApi.confirmar(S, 'f1', true);
    await inspeccionFinalApi.descartar(S, 'f1');
    expect(vi.mocked(api.post).mock.calls[0]).toEqual([`${BASE}/fotos/f1/confirmar`, { aceptoAdvertencias: false }]);
    expect(vi.mocked(api.post).mock.calls[1]).toEqual([`${BASE}/fotos/f1/confirmar`, { aceptoAdvertencias: true }]);
    expect(vi.mocked(api.post).mock.calls[2]).toEqual([`${BASE}/fotos/f1/descartar`, {}]);
    expect(await inspeccionFinalApi.url(S, 'f1')).toEqual({ url: 'https://x', expiraEnSegundos: 180 });
    expect(api.get).toHaveBeenCalledWith(`${BASE}/fotos/f1/url`);
  });

  it('ninguna ruta de la final usa la de la inicial', async () => {
    vi.mocked(api.post).mockResolvedValue({ status: 201, data: { foto: {}, excepcion: {} } });
    vi.mocked(api.get).mockResolvedValue({ data: {} });
    await inspeccionFinalApi.obtener(S);
    await inspeccionFinalApi.abrir(S);
    await inspeccionFinalApi.cerrar(S);
    await inspeccionFinalApi.registrarExcepcion(S, { angulo: 'a', motivo: 'acceso_bloqueado' });
    for (const [ruta] of [...vi.mocked(api.get).mock.calls, ...vi.mocked(api.post).mock.calls] as [string][]) {
      expect(ruta).toContain('/inspeccion-final');
    }
  });

  it('la foto inicial de guía se pide por el ángulo, codificado', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { disponible: false } });
    expect(await inspeccionFinalApi.fotoInicial(S, 'lateral_izquierdo')).toEqual({ disponible: false });
    expect(api.get).toHaveBeenCalledWith(`${BASE}/angulos/lateral_izquierdo/foto-inicial`);
    await inspeccionFinalApi.fotoInicial(S, 'a/b');
    expect(api.get).toHaveBeenLastCalledWith(`${BASE}/angulos/a%2Fb/foto-inicial`);
  });

  it('cerrar devuelve el resultado', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { cerrada: true, repetida: false, excepciones: 2 } });
    expect(await inspeccionFinalApi.cerrar(S)).toEqual({ cerrada: true, repetida: false, excepciones: 2 });
    expect(api.post).toHaveBeenCalledWith(`${BASE}/cerrar`, {});
  });
});

describe('excepciones', () => {
  it('registrar manda SOLO ángulo y motivo, y distingue la nueva (201) de la repetida (200)', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ status: 201, data: { excepcion: { id: 'e1', angulo: 'a', motivo: 'acceso_bloqueado', estado: 'activa' } } });
    const r = await inspeccionFinalApi.registrarExcepcion(S, { angulo: 'a', motivo: 'acceso_bloqueado' });
    expect(r).toEqual({ excepcion: { id: 'e1', angulo: 'a', motivo: 'acceso_bloqueado', estado: 'activa' }, nueva: true });
    expect(vi.mocked(api.post).mock.calls[0]).toEqual([`${BASE}/excepciones`, { angulo: 'a', motivo: 'acceso_bloqueado' }]);
    vi.mocked(api.post).mockResolvedValueOnce({ status: 200, data: { excepcion: { id: 'e1' } } });
    expect((await inspeccionFinalApi.registrarExcepcion(S, { angulo: 'a', motivo: 'acceso_bloqueado' })).nueva).toBe(false);
  });

  it('retirar', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { retirada: true, repetida: false } });
    expect(await inspeccionFinalApi.retirarExcepcion(S, 'e1')).toEqual({ retirada: true, repetida: false });
    expect(api.post).toHaveBeenCalledWith(`${BASE}/excepciones/e1/retirar`, {});
  });
});

describe('subir', () => {
  it('manda multipart con el archivo, el ángulo y la claveToma, a la ruta de la final', async () => {
    vi.mocked(api.post).mockResolvedValue({ status: 201, data: { foto: { id: 'f1', repetida: false } } });
    const r = await inspeccionFinalApi.subir(S, { uri: 'file:///tmp/a.jpg', angulo: 'frontal', claveToma: 'k-1' });
    expect(r).toEqual({ foto: { id: 'f1', repetida: false }, nueva: true });
    const [ruta, cuerpo, opciones] = vi.mocked(api.post).mock.calls[0] as [string, FormData, Record<string, unknown>];
    expect(ruta).toBe(`${BASE}/fotos`);
    expect(cuerpo).toBeInstanceOf(FormData);
    expect(cuerpo.get('angulo')).toBe('frontal');
    expect(cuerpo.get('claveToma')).toBe('k-1');
    expect(opciones.timeout).toBe(60_000);
  });

  it('un 200 es el reintento de una toma ya guardada (nueva = false)', async () => {
    vi.mocked(api.post).mockResolvedValue({ status: 200, data: { foto: { id: 'f1', repetida: true } } });
    expect((await inspeccionFinalApi.subir(S, { uri: 'file:///a.jpg', angulo: 'frontal', claveToma: 'k' })).nueva).toBe(false);
  });
});

describe('errores (nunca el error crudo)', () => {
  const fallo = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      return e as ErrorInspeccionApp;
    }
    throw new Error('Se esperaba un error');
  };

  it('un code conocido usa el mensaje en español del catálogo, con su status', async () => {
    vi.mocked(api.post).mockRejectedValue(respuesta(409, { code: 'TOPE_EXCEPCIONES', message: 'texto del servidor', max: 3 }));
    const e = await fallo(inspeccionFinalApi.registrarExcepcion(S, { angulo: 'a', motivo: 'acceso_bloqueado' }));
    expect(e).toBeInstanceOf(ErrorInspeccionApp);
    expect(e.code).toBe('TOPE_EXCEPCIONES');
    expect(e.status).toBe(409);
    expect(e.message).toMatch(/máximo de excepciones/);
    expect(e.message).not.toMatch(/texto del servidor/);
  });

  it('FALTAN_ANGULOS trae la lista de los que faltan', async () => {
    vi.mocked(api.post).mockRejectedValue(respuesta(409, { code: 'FALTAN_ANGULOS', faltan: ['frontal', 7] }));
    const e = await fallo(inspeccionFinalApi.cerrar(S));
    expect(e.faltan).toEqual(['frontal']);
  });

  it('sin respuesta del servidor: SIN_CONEXION; con tiempo agotado: TIEMPO_AGOTADO; ambos sin «hayRespuesta»', async () => {
    vi.mocked(api.post).mockRejectedValue(sinRespuesta());
    const a = await fallo(inspeccionFinalApi.cerrar(S));
    expect(a.code).toBe('SIN_CONEXION');
    expect(a.hayRespuesta).toBe(false);
    vi.mocked(api.get).mockRejectedValue(sinRespuesta('ECONNABORTED'));
    const b = await fallo(inspeccionFinalApi.obtener(S));
    expect(b.code).toBe('TIEMPO_AGOTADO');
  });

  it('un error que no es de axios sale como NO_DISPONIBLE genérico, sin su texto', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('boom con datos internos'));
    const e = await fallo(inspeccionFinalApi.obtener(S));
    expect(e.code).toBe('NO_DISPONIBLE');
    expect(e.message).not.toMatch(/boom/);
  });
});
