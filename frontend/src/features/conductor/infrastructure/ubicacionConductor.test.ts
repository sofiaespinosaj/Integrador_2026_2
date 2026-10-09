import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Location from 'expo-location';
import {
  verificarGpsHabilitado,
  verificarPermisoUbicacion,
  solicitarPermisoUbicacion,
  obtenerPosicionActual,
  iniciarSuscripcionUbicacion,
} from './ubicacionConductor';

vi.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  hasServicesEnabledAsync: vi.fn(),
  getForegroundPermissionsAsync: vi.fn(),
  requestForegroundPermissionsAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
  watchPositionAsync: vi.fn(),
}));

const mockLocation = vi.mocked(Location);

describe('ubicacionConductor (HU11)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('verificarGpsHabilitado', () => {
    it('retorna true cuando el hardware de GPS está encendido', async () => {
      mockLocation.hasServicesEnabledAsync.mockResolvedValue(true);
      expect(await verificarGpsHabilitado()).toBe(true);
    });

    it('retorna false si el hardware de GPS está apagado o falla', async () => {
      mockLocation.hasServicesEnabledAsync.mockResolvedValue(false);
      expect(await verificarGpsHabilitado()).toBe(false);

      mockLocation.hasServicesEnabledAsync.mockRejectedValue(new Error('fail'));
      expect(await verificarGpsHabilitado()).toBe(false);
    });
  });

  describe('verificarPermisoUbicacion', () => {
    it('retorna estado apagado si el GPS del teléfono no está habilitado', async () => {
      mockLocation.hasServicesEnabledAsync.mockResolvedValue(false);
      const res = await verificarPermisoUbicacion();
      expect(res.ok).toBe(false);
      expect(res.estado).toBe('apagado');
    });

    it('retorna concedido si el permiso ya fue otorgado', async () => {
      mockLocation.hasServicesEnabledAsync.mockResolvedValue(true);
      mockLocation.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' } as any);

      const res = await verificarPermisoUbicacion();
      expect(res.ok).toBe(true);
      expect(res.estado).toBe('concedido');
    });

    it('retorna denegado si el permiso no ha sido otorgado', async () => {
      mockLocation.hasServicesEnabledAsync.mockResolvedValue(true);
      mockLocation.getForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' } as any);

      const res = await verificarPermisoUbicacion();
      expect(res.ok).toBe(false);
      expect(res.estado).toBe('denegado');
    });
  });

  describe('solicitarPermisoUbicacion', () => {
    it('falla con estado apagado si el GPS del sistema está desactivado', async () => {
      mockLocation.hasServicesEnabledAsync.mockResolvedValue(false);
      const res = await solicitarPermisoUbicacion();
      expect(res.ok).toBe(false);
      expect(res.estado).toBe('apagado');
      expect(mockLocation.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    });

    it('solicita permisos y retorna concedido si el conductor acepta', async () => {
      mockLocation.hasServicesEnabledAsync.mockResolvedValue(true);
      mockLocation.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' } as any);

      const res = await solicitarPermisoUbicacion();
      expect(res.ok).toBe(true);
      expect(res.estado).toBe('concedido');
    });

    it('retorna denegado con mensaje explicativo si el conductor rechaza', async () => {
      mockLocation.hasServicesEnabledAsync.mockResolvedValue(true);
      mockLocation.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' } as any);

      const res = await solicitarPermisoUbicacion();
      expect(res.ok).toBe(false);
      expect(res.estado).toBe('denegado');
      expect(res.mensaje).toContain('Permiso de ubicación denegado');
    });
  });

  describe('obtenerPosicionActual', () => {
    it('devuelve las coordenadas del conductor', async () => {
      mockLocation.getCurrentPositionAsync.mockResolvedValue({
        coords: {
          latitude: 6.208,
          longitude: -75.567,
          altitude: 1500,
          speed: 10,
        },
        timestamp: 1700000000,
      } as any);

      const coords = await obtenerPosicionActual();
      expect(coords?.latitud).toBe(6.208);
      expect(coords?.longitud).toBe(-75.567);
      expect(coords?.timestamp).toBe(1700000000);
    });

    it('devuelve null si falla la lectura de posición', async () => {
      mockLocation.getCurrentPositionAsync.mockRejectedValue(new Error('error sensor'));
      const coords = await obtenerPosicionActual();
      expect(coords).toBeNull();
    });
  });

  describe('iniciarSuscripcionUbicacion', () => {
    it('inicia el seguimiento si los permisos están concedidos', async () => {
      mockLocation.hasServicesEnabledAsync.mockResolvedValue(true);
      mockLocation.getForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' } as any);

      const mockSub = { remove: vi.fn() };
      mockLocation.watchPositionAsync.mockResolvedValue(mockSub as any);

      const cb = vi.fn();
      const sub = await iniciarSuscripcionUbicacion(cb);
      expect(sub).toBe(mockSub);
      expect(mockLocation.watchPositionAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          accuracy: Location.Accuracy.High,
          timeInterval: 5000,
          distanceInterval: 5,
        }),
        expect.any(Function),
      );
    });

    it('no inicia el seguimiento si los permisos no están otorgados', async () => {
      mockLocation.hasServicesEnabledAsync.mockResolvedValue(true);
      mockLocation.getForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' } as any);

      const sub = await iniciarSuscripcionUbicacion(vi.fn());
      expect(sub).toBeNull();
      expect(mockLocation.watchPositionAsync).not.toHaveBeenCalled();
    });
  });
});
