import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { aceptar, estadoAceptacion, obtenerPendientes } from './aceptaciones';

vi.mock('@/core/api/client', () => ({ api: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as ReturnType<typeof vi.fn>;
const post = api.post as ReturnType<typeof vi.fn>;

describe('aceptar (POST /aceptaciones)', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(['biometria', 'terminos', 'privacidad', 'servicio'] as const)(
    'sin versión envía EXACTAMENTE { tipo } para %s (los flujos de siempre no cambian)',
    async (tipo) => {
      post.mockResolvedValueOnce({ data: { tipo, version: '1.0', aceptadoAt: '2026-10-05T15:04:05.000Z' } });
      await aceptar(tipo);
      expect(post).toHaveBeenCalledWith('/aceptaciones', { tipo });
      const cuerpo = post.mock.calls[0][1] as Record<string, unknown>;
      expect(Object.keys(cuerpo)).toEqual(['tipo']);
    },
  );

  it('con versión envía { tipo, version } y devuelve la aceptación registrada', async () => {
    const registrada = { tipo: 'servicio', version: '1.0', aceptadoAt: '2026-10-05T15:04:05.000Z' };
    post.mockResolvedValueOnce({ data: registrada });
    await expect(aceptar('servicio', '1.0')).resolves.toEqual(registrada);
    expect(post).toHaveBeenCalledWith('/aceptaciones', { tipo: 'servicio', version: '1.0' });
  });

  it('una versión explícitamente undefined equivale a no enviarla', async () => {
    post.mockResolvedValueOnce({ data: { tipo: 'terminos', version: '2.0', aceptadoAt: 'x' } });
    await aceptar('terminos', undefined);
    expect(post).toHaveBeenCalledWith('/aceptaciones', { tipo: 'terminos' });
  });

  it('el 409 de versión no vigente se propaga tal cual para que la pantalla lo distinga por su código', async () => {
    const error = { response: { status: 409, data: { message: 'La versión que viste ya no es la vigente. Léela de nuevo y acéptala', code: 'VERSION_NO_VIGENTE' } } };
    post.mockRejectedValueOnce(error);
    await expect(aceptar('servicio', '0.9')).rejects.toBe(error);
  });

  it('un fallo de red se propaga', async () => {
    const error = new Error('Network Error');
    post.mockRejectedValueOnce(error);
    await expect(aceptar('servicio', '1.0')).rejects.toBe(error);
  });
});

describe('estadoAceptacion (GET /aceptaciones/estado)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('pide el estado del tipo y devuelve la fecha de aceptación de la versión vigente', async () => {
    const estado = { aceptada: true, versionVigente: '1.0', versionAceptada: '1.0', aceptadoAt: '2026-10-05T15:04:05.000Z' };
    get.mockResolvedValueOnce({ data: estado });
    await expect(estadoAceptacion('servicio')).resolves.toEqual(estado);
    expect(get).toHaveBeenCalledWith('/aceptaciones/estado', { params: { tipo: 'servicio' } });
  });

  it('sin aceptar, aceptadoAt es nulo', async () => {
    get.mockResolvedValueOnce({ data: { aceptada: false, versionVigente: '1.0', versionAceptada: null, aceptadoAt: null } });
    expect((await estadoAceptacion('servicio')).aceptadoAt).toBeNull();
  });
});

describe('obtenerPendientes', () => {
  it('sigue pidiendo GET /aceptaciones/pendientes', async () => {
    get.mockResolvedValueOnce({ data: [] });
    await expect(obtenerPendientes()).resolves.toEqual([]);
    expect(get).toHaveBeenCalledWith('/aceptaciones/pendientes');
  });
});
