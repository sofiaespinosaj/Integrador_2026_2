import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { ErrorComparativoApp, comparativoApi } from './comparativoApi';

vi.mock('@/core/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock('axios', () => ({
  isAxiosError: (e: unknown) => typeof e === 'object' && e !== null && (e as { isAxiosError?: boolean }).isAxiosError === true,
}));

// HU19 · T37. Cliente HTTP del reporte comparativo: rutas y cuerpos exactos, respuestas normalizadas y errores traducidos (mensaje en español, status, code).
const S = 'srv-1';
const BASE = `/servicios/${S}/reporte-comparativo`;
const respuesta = (status: number, data: unknown, headers: Record<string, string> = {}) => ({ isAxiosError: true, response: { status, data, headers }, message: 'Request failed' });
const sinRespuesta = (code?: string) => ({ isAxiosError: true, code, message: 'Network Error' });
const VISTA = {
  estado: 'borrador_manual',
  modo: 'manual',
  textoModo: 'Revisado por tu conductor, sin análisis automático',
  sinBasePreexistentes: false,
  advertencias: [],
  porcentaje: null,
  porcentajeProvisional: true,
  cobertura: null,
  explicacionPorcentaje: 'Sin porcentaje',
  explicacionCobertura: '',
  angulosExigidos: 0,
  angulosComparables: 0,
  sinRespuesta: false,
  angulos: [],
};

beforeEach(() => vi.clearAllMocks());

describe('rutas y cuerpos', () => {
  it('obtener: GET y vista normalizada', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: VISTA });
    expect(await comparativoApi.obtener(S)).toMatchObject({ estado: 'borrador_manual' });
    expect(api.get).toHaveBeenCalledWith(BASE);
  });

  it('crear: POST vacío; 201 = nació ahora, 200 = ya existía', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ status: 201, data: VISTA }).mockResolvedValueOnce({ status: 200, data: VISTA });
    expect(await comparativoApi.crear(S)).toMatchObject({ creado: true, vista: { estado: 'borrador_manual' } });
    expect(await comparativoApi.crear(S)).toMatchObject({ creado: false });
    expect(api.post).toHaveBeenCalledWith(BASE, {});
  });

  it('auditar: PATCH con acción y solo los campos que aplican', async () => {
    vi.mocked(api.patch).mockResolvedValue({ data: { estado: 'confirmada', categoria: 'dano_nuevo', marca: 'con_diferencias' } });
    expect(await comparativoApi.auditar(S, 'd1', { accion: 'confirmar' })).toEqual({ estado: 'confirmada', categoria: 'dano_nuevo', marca: 'con_diferencias' });
    expect(api.patch).toHaveBeenCalledWith(`${BASE}/diferencias/d1`, { accion: 'confirmar' });
    await comparativoApi.auditar(S, 'd1', { accion: 'corregir', tipoFinal: 'rayon', hallazgoInicialId: 'h1', comentario: '  Nota  ' });
    expect(vi.mocked(api.patch).mock.calls[1]).toEqual([`${BASE}/diferencias/d1`, { accion: 'corregir', tipoFinal: 'rayon', hallazgoInicialId: 'h1', comentario: 'Nota' }]);
  });

  it('auditar: un comentario vacío SÍ se manda (borra el anterior)', async () => {
    vi.mocked(api.patch).mockResolvedValue({ data: { estado: 'confirmada', categoria: null, marca: 'igual' } });
    await comparativoApi.auditar(S, 'd1', { accion: 'confirmar', comentario: '   ' });
    expect(vi.mocked(api.patch).mock.calls[0]).toEqual([`${BASE}/diferencias/d1`, { accion: 'confirmar', comentario: '' }]);
  });

  it('agregar: POST con ángulo y tipo; omite lo vacío', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { id: 'n1', categoria: 'dano_nuevo' } });
    expect(await comparativoApi.agregar(S, { angulo: 'frente', tipo: 'golpe', comentario: ' ' })).toEqual({ id: 'n1', categoria: 'dano_nuevo' });
    expect(api.post).toHaveBeenCalledWith(`${BASE}/diferencias`, { angulo: 'frente', tipo: 'golpe' });
    await comparativoApi.agregar(S, { angulo: 'frente', tipo: 'rayon', hallazgoInicialId: 'h1', comentario: 'x' });
    expect(vi.mocked(api.post).mock.calls[1]).toEqual([`${BASE}/diferencias`, { angulo: 'frente', tipo: 'rayon', hallazgoInicialId: 'h1', comentario: 'x' }]);
  });

  it('marcarAngulo: PATCH con la marca; el ángulo va codificado', async () => {
    vi.mocked(api.patch).mockResolvedValue({ data: { marca: 'igual', repetida: false } });
    expect(await comparativoApi.marcarAngulo(S, 'lateral_izq', 'igual')).toEqual({ marca: 'igual', repetida: false });
    expect(api.patch).toHaveBeenCalledWith(`${BASE}/angulos/lateral_izq`, { marca: 'igual' });
  });

  it('confirmarSinDiferencias: POST y cuántos marcó', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { marcados: 3 } });
    expect(await comparativoApi.confirmarSinDiferencias(S)).toEqual({ marcados: 3 });
    expect(api.post).toHaveBeenCalledWith(`${BASE}/angulos/confirmar-sin-diferencias`, {});
  });

  it('confirmar: POST y el resultado (porcentaje puede ser nulo)', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { repetida: false, porcentaje: 66.7 } });
    expect(await comparativoApi.confirmar(S)).toEqual({ repetida: false, porcentaje: 66.7 });
    expect(api.post).toHaveBeenCalledWith(`${BASE}/confirmar`, {});
    vi.mocked(api.post).mockResolvedValue({ data: { repetida: true, porcentaje: null } });
    expect(await comparativoApi.confirmar(S)).toEqual({ repetida: true });
  });

  it('url: GET de la foto y URL firmada', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { url: 'https://x/y?token=1', expiraEnSegundos: 180 } });
    expect(await comparativoApi.url(S, 'f1')).toEqual({ url: 'https://x/y?token=1', expiraEnSegundos: 180 });
    expect(api.get).toHaveBeenCalledWith(`${BASE}/fotos/f1/url`);
  });

  it('una respuesta con forma inesperada es RESPUESTA_INVALIDA con mensaje genérico', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { algo: 1 } });
    await expect(comparativoApi.confirmar(S)).rejects.toMatchObject({ code: 'RESPUESTA_INVALIDA' });
    vi.mocked(api.get).mockResolvedValue({ data: { estado: 'raro' } });
    await expect(comparativoApi.obtener(S)).rejects.toMatchObject({ code: 'RESPUESTA_INVALIDA' });
  });
});

describe('traducción de errores', () => {
  it('un code conocido usa el texto del catálogo, no el del servidor', async () => {
    vi.mocked(api.get).mockRejectedValue(respuesta(404, { code: 'REPORTE_NO_ENCONTRADO', message: 'texto del servidor' }));
    const e = (await comparativoApi.obtener(S).catch((x: unknown) => x)) as ErrorComparativoApp;
    expect(e).toBeInstanceOf(ErrorComparativoApp);
    expect(e).toMatchObject({ code: 'REPORTE_NO_ENCONTRADO', status: 404, hayRespuesta: true });
    expect(e.message).not.toBe('texto del servidor');
  });

  it('QUEDAN_SIN_AUDITAR lleva cuántas faltan en el mensaje y en `faltantes`', async () => {
    vi.mocked(api.post).mockRejectedValue(respuesta(409, { code: 'QUEDAN_SIN_AUDITAR', propuestas: 2, angulosSinMarca: ['frente', 'atras'] }));
    const e = (await comparativoApi.confirmar(S).catch((x: unknown) => x)) as ErrorComparativoApp;
    expect(e.faltantes).toEqual({ propuestas: 2, angulosSinMarca: 2 });
    expect(e.message).toMatch(/2 diferencias propuestas/);
  });

  it('429 trae la espera de la cabecera', async () => {
    vi.mocked(api.get).mockRejectedValue(respuesta(429, { code: 'DEMASIADAS_PETICIONES' }, { 'retry-after': '7' }));
    expect(await comparativoApi.obtener(S).catch((x: unknown) => x)).toMatchObject({ status: 429, esperaSegundos: 7 });
  });

  it('sin respuesta del servidor: SIN_CONEXION o TIEMPO_AGOTADO, sin hayRespuesta', async () => {
    vi.mocked(api.get).mockRejectedValueOnce(sinRespuesta()).mockRejectedValueOnce(sinRespuesta('ECONNABORTED'));
    expect(await comparativoApi.obtener(S).catch((x: unknown) => x)).toMatchObject({ code: 'SIN_CONEXION', hayRespuesta: false });
    expect(await comparativoApi.obtener(S).catch((x: unknown) => x)).toMatchObject({ code: 'TIEMPO_AGOTADO', hayRespuesta: false });
  });

  it('un error que no es de red ni del servidor sale con el mensaje genérico', async () => {
    vi.mocked(api.get).mockRejectedValue(new Error('boom interno'));
    const e = (await comparativoApi.obtener(S).catch((x: unknown) => x)) as ErrorComparativoApp;
    expect(e.message).not.toMatch(/boom/);
  });
});
