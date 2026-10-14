import { describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import {
  iniciarSesionLicenciaDidit,
  verificarEstadoLicenciaDidit,
  consultarDetalleLicencia,
} from './didit-licencia-api';

vi.mock('@/core/api/client', () => ({
  api: {
    post: vi.fn(),
    get: vi.fn(),
  },
}));

describe('didit-licencia-api', () => {
  it('iniciarSesionLicenciaDidit llama a POST /didit/licencia/session', async () => {
    (api.post as any).mockResolvedValueOnce({
      data: {
        session_id: 'sess-123',
        url: 'https://verify.didit.me/u/workflow?session_id=sess-123',
      },
    });

    const res = await iniciarSesionLicenciaDidit();
    expect(res.session_id).toBe('sess-123');
    expect(api.post).toHaveBeenCalledWith('/didit/licencia/session');
  });

  it('verificarEstadoLicenciaDidit llama a POST /didit/licencia/verify-status con session_id', async () => {
    (api.post as any).mockResolvedValueOnce({
      data: {
        session_id: 'sess-123',
        resultado: 'aprobado',
        mensaje: 'Licencia aprobada',
      },
    });

    const res = await verificarEstadoLicenciaDidit('sess-123');
    expect(res.resultado).toBe('aprobado');
    expect(api.post).toHaveBeenCalledWith('/didit/licencia/verify-status', {
      session_id: 'sess-123',
    });
  });

  it('consultarDetalleLicencia llama a GET /didit/licencia/detalle', async () => {
    (api.get as any).mockResolvedValueOnce({
      data: {
        conductor_id: 'cond-1',
        cedula: '1098765432',
        estado_verificacion: 'pendiente',
        estado_disponibilidad: 'bloqueado',
        licencia: null,
      },
    });

    const res = await consultarDetalleLicencia();
    expect(res.conductor_id).toBe('cond-1');
    expect(res.estado_verificacion).toBe('pendiente');
    expect(api.get).toHaveBeenCalledWith('/didit/licencia/detalle');
  });
});
