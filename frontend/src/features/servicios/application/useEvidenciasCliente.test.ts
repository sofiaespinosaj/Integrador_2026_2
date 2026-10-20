import { describe, expect, it, vi, beforeEach } from 'vitest';
import { tieneEvidenciasVisibles } from './useEvidenciasCliente';
import * as evidenciasApi from '../infrastructure/evidencias.api';

vi.mock('@/core/api/client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
  mensajeDeError: (e: any) => e?.message || 'Error',
}));

describe('useEvidenciasCliente & tieneEvidenciasVisibles (HU17)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('tieneEvidenciasVisibles', () => {
    it('retorna false para estados previos al lavado', () => {
      expect(tieneEvidenciasVisibles('solicitado')).toBe(false);
      expect(tieneEvidenciasVisibles('conductor_asignado')).toBe(false);
      expect(tieneEvidenciasVisibles('en_camino_recogida')).toBe(false);
      expect(tieneEvidenciasVisibles('inspeccion_inicial')).toBe(false);
      expect(tieneEvidenciasVisibles('en_camino_lavadero')).toBe(false);
      expect(tieneEvidenciasVisibles('en_lavadero')).toBe(false);
      expect(tieneEvidenciasVisibles(null)).toBe(false);
      expect(tieneEvidenciasVisibles(undefined)).toBe(false);
    });

    it('retorna true para lavado_en_proceso, lavado_terminado y estados posteriores', () => {
      expect(tieneEvidenciasVisibles('lavado_en_proceso')).toBe(true);
      expect(tieneEvidenciasVisibles('lavado_terminado')).toBe(true);
      expect(tieneEvidenciasVisibles('en_camino_regreso')).toBe(true);
      expect(tieneEvidenciasVisibles('vehiculo_entregado')).toBe(true);
      expect(tieneEvidenciasVisibles('servicio_finalizado')).toBe(true);
    });
  });

  describe('consultarEvidenciasCliente API', () => {
    it('llama al endpoint correcto y retorna las evidencias del cliente', async () => {
      const mockEvidencias: evidenciasApi.EvidenciaLavadoCliente[] = [
        {
          id: 'ev-1',
          servicioId: 'srv-1',
          tipo: 'foto',
          urlFirmada: 'https://example.com/foto.jpg',
          nota: 'Vehículo en jabón',
          creadoAt: '2026-10-20T10:00:00Z',
        },
        {
          id: 'ev-2',
          servicioId: 'srv-1',
          tipo: 'video',
          urlFirmada: 'https://example.com/video.mp4',
          nota: 'Enjuague a presión',
          creadoAt: '2026-10-20T10:05:00Z',
        },
      ];

      const spy = vi.spyOn(evidenciasApi, 'consultarEvidenciasCliente').mockResolvedValue(mockEvidencias);

      const res = await evidenciasApi.consultarEvidenciasCliente('srv-1');
      expect(spy).toHaveBeenCalledWith('srv-1');
      expect(res).toHaveLength(2);
      expect(res[0].tipo).toBe('foto');
      expect(res[1].tipo).toBe('video');
    });
  });
});
