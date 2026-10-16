import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { ErrorReporteApp, reporteApi } from './reporteApi';

vi.mock('@/core/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock('axios', () => ({
  isAxiosError: (e: unknown) => typeof e === 'object' && e !== null && (e as { isAxiosError?: boolean }).isAxiosError === true,
}));

// HU15 · T33 · RH15-65, RH15-67. Cliente HTTP del reporte: rutas y cuerpos exactos, respuestas normalizadas, y errores traducidos a ErrorReporteApp
// (mensaje en español, status, code, espera y pendientes). Con un `api` falso: aquí no hay red.
const S = 'srv-1';
const BASE = `/servicios/${S}/reporte-inicial`;
const respuesta = (status: number, data: unknown, headers: Record<string, string> = {}) => ({ isAxiosError: true, response: { status, data, headers }, message: 'Request failed' });
const sinRespuesta = (code?: string) => ({ isAxiosError: true, code, message: 'Network Error' });
const VISTA = { disponible: true, id: 'r1', version: 1, estado: 'borrador_manual', sinRespuesta: false, fotos: [], hallazgos: [] };

beforeEach(() => vi.clearAllMocks());

describe('rutas y cuerpos', () => {
  it('obtener: GET y vista normalizada', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: VISTA });
    expect(await reporteApi.obtener(S)).toMatchObject({ disponible: true, id: 'r1' });
    expect(api.get).toHaveBeenCalledWith(BASE);
  });

  it('obtener: el cliente sin reporte enviado recibe { disponible: false }', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { disponible: false } });
    expect(await reporteApi.obtener(S)).toEqual({ disponible: false });
  });

  it('crear: POST con cuerpo vacío; 201 = nació ahora, 200 = ya existía', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ status: 201, data: VISTA }).mockResolvedValueOnce({ status: 200, data: VISTA });
    expect(await reporteApi.crear(S)).toMatchObject({ creado: true, vista: { id: 'r1' } });
    expect(await reporteApi.crear(S)).toMatchObject({ creado: false });
    expect(api.post).toHaveBeenCalledWith(BASE, {});
  });

  it('agregarHallazgo: manda SOLO los campos permitidos y omite los vacíos', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { hallazgoId: 'h9' } });
    const zona = { x: 0.1, y: 0.2, ancho: 0.3, alto: 0.1 };
    expect(await reporteApi.agregarHallazgo(S, { fotoId: 'f1', tipo: 'golpe', zona, comentario: 'Golpe en la puerta' })).toEqual({ hallazgoId: 'h9' });
    expect(api.post).toHaveBeenCalledWith(`${BASE}/hallazgos`, { fotoId: 'f1', tipo: 'golpe', zona, comentario: 'Golpe en la puerta' });
    await reporteApi.agregarHallazgo(S, { fotoId: 'f1', tipo: 'rayon', comentario: '   ' });
    expect(vi.mocked(api.post).mock.calls[1]).toEqual([`${BASE}/hallazgos`, { fotoId: 'f1', tipo: 'rayon' }]);
  });

  it('auditarHallazgo: PATCH con estado y/o comentario', async () => {
    vi.mocked(api.patch).mockResolvedValue({ data: { hallazgoId: 'h1', estado: 'confirmado' } });
    expect(await reporteApi.auditarHallazgo(S, 'h1', { estado: 'confirmado' })).toEqual({ hallazgoId: 'h1', estado: 'confirmado' });
    expect(api.patch).toHaveBeenCalledWith(`${BASE}/hallazgos/h1`, { estado: 'confirmado' });
    await reporteApi.auditarHallazgo(S, 'h1', { estado: 'descartado', comentario: 'Es un reflejo' });
    expect(vi.mocked(api.patch).mock.calls[1]).toEqual([`${BASE}/hallazgos/h1`, { estado: 'descartado', comentario: 'Es un reflejo' }]);
  });

  it('enviar, ajustar, marcarVisto: POST con cuerpo vacío', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { estado: 'enviado_cliente', repetida: false } });
    vi.mocked(api.post).mockResolvedValueOnce({ status: 201, data: { reporteId: 'r2', repetida: false } });
    vi.mocked(api.post).mockResolvedValueOnce({ data: {} });
    expect(await reporteApi.enviar(S)).toEqual({ estado: 'enviado_cliente', repetida: false });
    expect(await reporteApi.ajustar(S)).toEqual({ reporteId: 'r2', repetida: false });
    await reporteApi.marcarVisto(S);
    expect(vi.mocked(api.post).mock.calls.map((c) => c[0])).toEqual([`${BASE}/enviar`, `${BASE}/ajustar`, `${BASE}/visto`]);
    for (const c of vi.mocked(api.post).mock.calls) expect(c[1]).toEqual({});
  });

  it('responder: manda aceptar, el comentario, las marcas y los agregados con los nombres del backend', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { resultado: 'con_discrepancia', repetida: false, conCorrecciones: false } });
    const r = await reporteApi.responder(S, {
      aceptar: false,
      comentario: 'No veo ese rayón',
      marcas: [{ hallazgoId: 'h1', noCoincide: true, comentario: 'No coincide' }],
      agregados: [{ fotoId: 'f2', tipo: 'abolladura', zona: { x: 0.5, y: 0.5, ancho: 0.2, alto: 0.2 }, comentario: 'Falta este' }],
    });
    expect(r).toEqual({ resultado: 'con_discrepancia', repetida: false, conCorrecciones: false });
    expect(api.post).toHaveBeenCalledWith(`${BASE}/responder`, {
      aceptar: false,
      comentario: 'No veo ese rayón',
      marcas: [{ hallazgoId: 'h1', noCoincide: true, comentario: 'No coincide' }],
      agregados: [{ fotoId: 'f2', tipo: 'abolladura', zona: { x: 0.5, y: 0.5, ancho: 0.2, alto: 0.2 }, comentario: 'Falta este' }],
    });
  });

  it('responder: aceptar sin nada más manda solo { aceptar: true } (no listas vacías ni comentarios en blanco)', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { resultado: 'aceptado', repetida: false, conCorrecciones: false } });
    await reporteApi.responder(S, { aceptar: true, comentario: '  ' });
    expect(api.post).toHaveBeenCalledWith(`${BASE}/responder`, { aceptar: true });
  });

  it('url: GET de la URL firmada', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { url: 'https://x.invalido/foto', expiraEnSegundos: 180 } });
    expect(await reporteApi.url(S, 'f1')).toEqual({ url: 'https://x.invalido/foto', expiraEnSegundos: 180 });
    expect(api.get).toHaveBeenCalledWith(`${BASE}/fotos/f1/url`);
  });

  it('avisos y pendientes: rutas propias y listas normalizadas', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: [{ servicioId: 's1', reporteId: 'r1', version: 1, estado: 'aceptado', conCorrecciones: true, respondidoAt: '2026-10-16T10:00:00.000Z', escalado: false }] });
    vi.mocked(api.get).mockResolvedValueOnce({ data: [{ servicioId: 's1', reporteId: 'r1', version: 1, enviadoAt: '2026-10-16T09:00:00.000Z', sinRespuesta: false }] });
    expect(await reporteApi.avisos()).toHaveLength(1);
    expect(await reporteApi.pendientes()).toHaveLength(1);
    expect(vi.mocked(api.get).mock.calls.map((c) => c[0])).toEqual(['/reportes-inicial/avisos', '/reportes-inicial/pendientes']);
  });

  it('una respuesta con forma rara es RESPUESTA_INVALIDA, no un valor roto en pantalla', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { esto: 'no es un reporte' } });
    await expect(reporteApi.obtener(S)).rejects.toMatchObject({ code: 'RESPUESTA_INVALIDA', message: 'No pudimos completar la operación. Intenta de nuevo.' });
    vi.mocked(api.post).mockResolvedValue({ data: 'raro' });
    await expect(reporteApi.enviar(S)).rejects.toMatchObject({ code: 'RESPUESTA_INVALIDA' });
  });
});

describe('errores traducidos a ErrorReporteApp', () => {
  const falla = async (error: unknown) => {
    vi.mocked(api.get).mockRejectedValue(error);
    return reporteApi.obtener(S).then(
      () => {
        throw new Error('debía fallar');
      },
      (e: unknown) => e as ErrorReporteApp,
    );
  };

  it('un code conocido usa el texto del catálogo (en español), con status y code', async () => {
    const e = await falla(respuesta(404, { code: 'REPORTE_NO_ENCONTRADO', message: 'Texto del servidor que no se usa' }));
    expect(e).toBeInstanceOf(ErrorReporteApp);
    expect(e).toMatchObject({ message: 'No encontramos este reporte.', code: 'REPORTE_NO_ENCONTRADO', status: 404, hayRespuesta: true });
  });

  it('HALLAZGOS_SIN_REVISAR trae cuántos faltan y los pone en el mensaje', async () => {
    vi.mocked(api.post).mockRejectedValue(respuesta(409, { code: 'HALLAZGOS_SIN_REVISAR', pendientes: 2 }));
    const e = await reporteApi.enviar(S).catch((x: ErrorReporteApp) => x);
    expect(e).toMatchObject({ code: 'HALLAZGOS_SIN_REVISAR', status: 409, pendientes: 2, message: 'Revisa los 2 hallazgos pendientes antes de enviar.' });
  });

  it('429 lee la espera de la cabecera Retry-After o del cuerpo', async () => {
    expect(await falla(respuesta(429, { code: 'DEMASIADAS_PETICIONES' }, { 'retry-after': '7' }))).toMatchObject({ code: 'DEMASIADAS_PETICIONES', esperaSegundos: 7, status: 429 });
    expect(await falla(respuesta(429, { code: 'DEMASIADAS_PETICIONES', esperaSegundos: 3 }))).toMatchObject({ esperaSegundos: 3 });
  });

  it('sin code, usa el mensaje corto del servidor (ya viene en español); si es largo o falta, el genérico', async () => {
    expect(await falla(respuesta(403, { message: 'No tienes permiso para esta acción' }))).toMatchObject({ message: 'No tienes permiso para esta acción', code: 'SIN_CODIGO' });
    expect(await falla(respuesta(500, { message: 'x'.repeat(200) }))).toMatchObject({ message: 'No pudimos completar la operación. Intenta de nuevo.' });
    expect(await falla(respuesta(500, null))).toMatchObject({ message: 'No pudimos completar la operación. Intenta de nuevo.' });
  });

  it('sin respuesta del servidor: SIN_CONEXION, o TIEMPO_AGOTADO si se agotó la espera', async () => {
    expect(await falla(sinRespuesta())).toMatchObject({ code: 'SIN_CONEXION', hayRespuesta: false, status: undefined });
    expect(await falla(sinRespuesta('ECONNABORTED'))).toMatchObject({ code: 'TIEMPO_AGOTADO', hayRespuesta: false });
    expect(await falla(sinRespuesta('ETIMEDOUT'))).toMatchObject({ code: 'TIEMPO_AGOTADO' });
  });

  it('un error que no es de la red ni del servidor cae en el genérico, sin su texto', async () => {
    const e = await falla(new TypeError('Cannot read properties of undefined (reading x)'));
    expect(e).toMatchObject({ code: 'NO_DISPONIBLE', message: 'No pudimos completar la operación. Intenta de nuevo.', hayRespuesta: false });
    expect(e.message).not.toMatch(/Cannot read/);
  });

  it('el texto de ningún error trae valores técnicos', async () => {
    for (const error of [respuesta(400, { code: 'DATOS_INVALIDOS' }), respuesta(409, { code: 'REPORTE_GENERANDO' }), sinRespuesta(), respuesta(503, { code: 'NO_DISPONIBLE' })]) {
      expect((await falla(error)).message).not.toMatch(/undefined|null|NaN|\[object|AxiosError/i);
    }
  });
});
