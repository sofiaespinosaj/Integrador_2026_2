import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api } from '@/core/api/client';
import { asignacionApi } from './asignacion.api';

vi.mock('@/core/api/client', () => ({
  api: {
    post: vi.fn(),
  },
  mensajeDeError: vi.fn((err) => (err?.message ? String(err.message) : 'Error inesperado')),
}));

describe('asignacionApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('aceptar envía POST /asignaciones/:id/aceptar y devuelve la respuesta', async () => {
    vi.mocked(api.post).mockResolvedValue({
      data: {
        ok: true,
        resultado: 'asignado',
        estado: 'conductor_asignado',
      },
    });

    const res = await asignacionApi.aceptar('srv-123');
    expect(api.post).toHaveBeenCalledWith('/asignaciones/srv-123/aceptar');
    expect(res).toEqual({
      ok: true,
      resultado: 'asignado',
      estado: 'conductor_asignado',
    });
  });

  it('aceptar maneja errores y devuelve ok: false con mensaje', async () => {
    vi.mocked(api.post).mockRejectedValue(new Error('Este servicio ya fue asignado a otro conductor'));

    const res = await asignacionApi.aceptar('srv-123');
    expect(res.ok).toBe(false);
    expect(res.mensajeError).toBe('Este servicio ya fue asignado a otro conductor');
  });

  it('rechazar envía POST /asignaciones/:id/rechazar y retorna { ok: true }', async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { ok: true, rechazado: true } });

    const res = await asignacionApi.rechazar('srv-123');
    expect(api.post).toHaveBeenCalledWith('/asignaciones/srv-123/rechazar');
    expect(res).toEqual({ ok: true });
  });
});
