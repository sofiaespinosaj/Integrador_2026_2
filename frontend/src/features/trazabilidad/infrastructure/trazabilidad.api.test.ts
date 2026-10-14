import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { getTrazabilidad } from './trazabilidad.api';

vi.mock('@/core/api/client', () => ({ api: { get: vi.fn() } }));

const CUERPO = {
  servicioId: 'srv-1',
  estado: 'solicitado',
  generadoAt: '2026-10-07T20:15:00.000Z',
  eventos: [{ estado: 'solicitado', fechaHora: '2026-10-07T14:00:00.000Z' }],
};

describe('getTrazabilidad', () => {
  beforeEach(() => vi.clearAllMocks());

  it('pide GET /servicios/:id/trazabilidad y devuelve el cuerpo', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: CUERPO });
    await expect(getTrazabilidad('srv-1')).resolves.toEqual(CUERPO);
    expect(api.get).toHaveBeenCalledWith('/servicios/srv-1/trazabilidad');
  });

  it('codifica el id en la ruta', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: CUERPO });
    await getTrazabilidad('a/b');
    expect(api.get).toHaveBeenCalledWith('/servicios/a%2Fb/trazabilidad');
  });

  it('el 404 y los demás errores se propagan tal cual', async () => {
    const error = { response: { status: 404 } };
    vi.mocked(api.get).mockRejectedValue(error);
    await expect(getTrazabilidad('srv-1')).rejects.toBe(error);
  });
});
