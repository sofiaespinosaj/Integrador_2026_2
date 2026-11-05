import { describe, it, expect, vi, beforeEach } from 'vitest';
import { api } from '@/core/api/client';
import {
  transicionarServicioConductor,
  confirmarEntregaConforme,
  consultarMisGananciasConductor,
} from './transicion-conductor.api';

vi.mock('@/core/api/client', () => ({
  api: {
    post: vi.fn(),
    get: vi.fn(),
  },
  mensajeDeError: vi.fn((err: any) => err?.response?.data?.message || err?.message || 'Error desconocido'),
}));

describe('transicion-conductor.api (HU09 / HU22)', () => {
  const SERVICIO_ID = 'svc-1234';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('transicionarServicioConductor', () => {
    it('envía solicitud POST a /servicios/:id/transicion y retorna respuesta exitosa', async () => {
      vi.mocked(api.post).mockResolvedValueOnce({
        data: { resultado: 'cambiado', estado: 'en_camino_recogida' },
      } as any);

      const res = await transicionarServicioConductor(
        SERVICIO_ID,
        'conductor_asignado',
        'en_camino_recogida',
      );

      expect(api.post).toHaveBeenCalledWith(
        `/servicios/${SERVICIO_ID}/transicion`,
        {
          estadoEsperado: 'conductor_asignado',
          estadoDestino: 'en_camino_recogida',
          motivo: null,
        },
      );
      expect(res).toEqual({
        ok: true,
        resultado: 'cambiado',
        estado: 'en_camino_recogida',
      });
    });

    it('captura errores HTTP y devuelve ok: false con mensaje', async () => {
      vi.mocked(api.post).mockRejectedValueOnce(new Error('Fallo de conexión'));

      const res = await transicionarServicioConductor(
        SERVICIO_ID,
        'conductor_asignado',
        'en_camino_recogida',
      );

      expect(res.ok).toBe(false);
      expect(res.mensajeError).toBe('Fallo de conexión');
    });
  });

  describe('confirmarEntregaConforme (HU22)', () => {
    it('envía coordenadas a /servicios/:id/confirmar-entrega y confirma finalización', async () => {
      vi.mocked(api.post).mockResolvedValueOnce({
        data: { finalizado: true, estado: 'servicio_finalizado' },
      } as any);

      const coords = { latitud: 5.0689, longitud: -75.5173 };
      const res = await confirmarEntregaConforme(SERVICIO_ID, coords);

      expect(api.post).toHaveBeenCalledWith(
        `/servicios/${SERVICIO_ID}/confirmar-entrega`,
        coords,
      );
      expect(res).toEqual({
        ok: true,
        finalizado: true,
        estado: 'servicio_finalizado',
      });
    });

    it('captura error si el reporte comparativo no está validado aún', async () => {
      vi.mocked(api.post).mockRejectedValueOnce({
        response: { data: { message: 'El reporte comparativo debe ser validado por el cliente' } },
      });

      const res = await confirmarEntregaConforme(SERVICIO_ID, { latitud: 5.06, longitud: -75.51 });

      expect(res.ok).toBe(false);
      expect(res.mensajeError).toContain('reporte comparativo');
    });
  });

  describe('consultarMisGananciasConductor (HU22)', () => {
    it('consulta GET /servicios/conductor/mis-ganancias y retorna el resumen de saldos', async () => {
      const mockResumen = {
        saldoPendiente: 24000,
        saldoLiquidado: 40000,
        totalGanado: 64000,
        serviciosCompletados: 4,
        liquidaciones: [],
      };
      vi.mocked(api.get).mockResolvedValueOnce({ data: mockResumen } as any);

      const res = await consultarMisGananciasConductor();

      expect(api.get).toHaveBeenCalledWith('/servicios/conductor/mis-ganancias');
      expect(res).toEqual(mockResumen);
    });
  });
});
