import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { comparativoApi } from './comparativoApi';

vi.mock('@/core/api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
vi.mock('axios', () => ({
  isAxiosError: (e: unknown) => typeof e === 'object' && e !== null && (e as { isAxiosError?: boolean }).isAxiosError === true,
}));

// HU19 · T57. El cliente HTTP del CLIENTE: la vista recortada, responder y el estado liviano. Rutas y cuerpos exactos, respuestas comprobadas, errores en español.
const S = 'srv-1';
const BASE = `/servicios/${S}/reporte-comparativo`;
const respuesta = (status: number, data: unknown, headers: Record<string, string> = {}) => ({ isAxiosError: true, response: { status, data, headers }, message: 'Request failed' });
const VISTA_CLIENTE = {
  estado: 'confirmado_conductor', modo: 'manual', textoModo: 't', sinBasePreexistentes: false, reporteInicialDisponible: true, advertencias: [], porcentaje: 100, porcentajeProvisional: false,
  cobertura: 1, explicacionPorcentaje: 'e', explicacionCobertura: 'c', angulosExigidos: 1, angulosComparables: 1, sinRespuesta: false, angulos: [],
};

beforeEach(() => vi.clearAllMocks());

describe('obtenerComoCliente', () => {
  it('GET de la misma ruta y vista del cliente normalizada', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: VISTA_CLIENTE });
    expect(await comparativoApi.obtenerComoCliente(S)).toMatchObject({ estado: 'confirmado_conductor', reporteInicialDisponible: true, porcentaje: 100 });
    expect(api.get).toHaveBeenCalledWith(BASE);
  });

  it('un estado que el cliente no ve (borrador) es una respuesta inválida, no una pantalla', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { ...VISTA_CLIENTE, estado: 'borrador_ia' } });
    await expect(comparativoApi.obtenerComoCliente(S)).rejects.toMatchObject({ code: 'RESPUESTA_INVALIDA' });
  });

  it('antes de que el conductor confirme, el servidor responde 404 y se traduce al mensaje en español', async () => {
    vi.mocked(api.get).mockRejectedValue(respuesta(404, { code: 'REPORTE_NO_ENCONTRADO', message: 'texto del servidor' }));
    const e = (await comparativoApi.obtenerComoCliente(S).catch((x: unknown) => x)) as { code: string; status: number; message: string };
    expect(e).toMatchObject({ code: 'REPORTE_NO_ENCONTRADO', status: 404 });
    expect(e.message).not.toBe('texto del servidor');
  });
});

describe('responder', () => {
  it('POST /responder con la decisión, el comentario y las marcas tal como salen del dominio', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { estado: 'validado_cliente', repetida: false, conObservaciones: true } });
    const r = await comparativoApi.responder(S, { decision: 'validar', comentario: 'Observación', marcas: [{ diferenciaId: 'd1', comentario: 'No coincide' }, { diferenciaId: 'd2' }] });
    expect(r).toEqual({ estado: 'validado_cliente', repetida: false, conObservaciones: true });
    expect(api.post).toHaveBeenCalledWith(`${BASE}/responder`, { decision: 'validar', comentario: 'Observación', marcas: [{ diferenciaId: 'd1', comentario: 'No coincide' }, { diferenciaId: 'd2' }] });
  });

  it('validar sin nada manda solo la decisión', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { estado: 'validado_cliente', repetida: true, conObservaciones: false } });
    await comparativoApi.responder(S, { decision: 'validar' });
    expect(api.post).toHaveBeenCalledWith(`${BASE}/responder`, { decision: 'validar' });
  });

  it('una respuesta con forma inesperada es RESPUESTA_INVALIDA', async () => {
    for (const data of [null, { estado: 'validado_cliente' }, { estado: 'raro', repetida: false, conObservaciones: true }, { estado: 'validado_cliente', repetida: 'no', conObservaciones: true }]) {
      vi.mocked(api.post).mockResolvedValue({ data });
      await expect(comparativoApi.responder(S, { decision: 'validar' })).rejects.toMatchObject({ code: 'RESPUESTA_INVALIDA' });
    }
  });

  it('los errores del servidor salen con el mensaje del catálogo: ya respondió, sin comentario, 429', async () => {
    vi.mocked(api.post).mockRejectedValueOnce(respuesta(409, { code: 'DECISION_YA_REGISTRADA' }));
    expect(await comparativoApi.responder(S, { decision: 'desacuerdo', comentario: 'x' }).catch((x: unknown) => x)).toMatchObject({ code: 'DECISION_YA_REGISTRADA', status: 409, message: 'Ya registraste una respuesta distinta para este reporte.' });
    vi.mocked(api.post).mockRejectedValueOnce(respuesta(400, { code: 'DESACUERDO_SIN_COMENTARIO' }));
    expect(await comparativoApi.responder(S, { decision: 'desacuerdo' }).catch((x: unknown) => x)).toMatchObject({ code: 'DESACUERDO_SIN_COMENTARIO', status: 400 });
    vi.mocked(api.post).mockRejectedValueOnce(respuesta(429, { code: 'DEMASIADAS_PETICIONES' }, { 'retry-after': '4' }));
    expect(await comparativoApi.responder(S, { decision: 'validar' }).catch((x: unknown) => x)).toMatchObject({ status: 429, esperaSegundos: 4 });
  });
});

describe('estado', () => {
  it('GET /estado y solo las cuatro claves', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { estado: 'validado_cliente', cobroHabilitado: true, entregadoPorBypass: false, validadoAt: '2026-10-26T10:00:00.000Z', otro: 'no' } });
    expect(await comparativoApi.estado(S)).toEqual({ estado: 'validado_cliente', cobroHabilitado: true, entregadoPorBypass: false, validadoAt: '2026-10-26T10:00:00.000Z' });
    expect(api.get).toHaveBeenCalledWith(`${BASE}/estado`);
  });

  it('acepta «sin_reporte» y nulos; una forma inesperada es RESPUESTA_INVALIDA', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { estado: 'sin_reporte', cobroHabilitado: false, entregadoPorBypass: null, validadoAt: null } });
    expect(await comparativoApi.estado(S)).toEqual({ estado: 'sin_reporte', cobroHabilitado: false, entregadoPorBypass: null, validadoAt: null });
    for (const data of [null, { estado: 'raro', cobroHabilitado: false }, { estado: 'sin_reporte', cobroHabilitado: 'no' }]) {
      vi.mocked(api.get).mockResolvedValue({ data });
      await expect(comparativoApi.estado(S)).rejects.toMatchObject({ code: 'RESPUESTA_INVALIDA' });
    }
  });
});
