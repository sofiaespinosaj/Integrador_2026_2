import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Alert } from 'react-native';
import { obtenerAccionSiguiente, useTransicionServicio } from './useTransicionServicio';
import { transicionarServicioConductor } from '../infrastructure/transicion-conductor.api';
import { registrarUbicacionConductor } from '@/features/didit/infrastructure/didit-licencia-api';

vi.mock('../infrastructure/transicion-conductor.api', () => ({
  transicionarServicioConductor: vi.fn(),
}));

vi.mock('@/features/didit/infrastructure/didit-licencia-api', () => ({
  registrarUbicacionConductor: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('react-native', () => ({
  Alert: {
    alert: vi.fn(),
  },
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (val: any) => [val, vi.fn()],
    useCallback: (fn: any) => fn,
  };
});

describe('useTransicionServicio & obtenerAccionSiguiente (HU12/HU11)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('obtenerAccionSiguiente', () => {
    it('conductor_asignado avanza a en_camino_recogida', () => {
      const accion = obtenerAccionSiguiente('conductor_asignado');
      expect(accion).not.toBeNull();
      expect(accion?.estadoDestino).toBe('en_camino_recogida');
      expect(accion?.textoBoton).toContain('Iniciar Ruta');
    });

    it('en_camino_recogida avanza a inspeccion_inicial', () => {
      const accion = obtenerAccionSiguiente('en_camino_recogida');
      expect(accion?.estadoDestino).toBe('inspeccion_inicial');
      expect(accion?.textoBoton).toContain('Llegué al Domicilio');
    });

    it('inspeccion_inicial avanza a en_camino_lavadero', () => {
      const accion = obtenerAccionSiguiente('inspeccion_inicial');
      expect(accion?.estadoDestino).toBe('en_camino_lavadero');
      expect(accion?.textoBoton).toContain('Hacia el Lavadero Aliado');
    });

    it('en_camino_lavadero avanza a en_lavadero', () => {
      const accion = obtenerAccionSiguiente('en_camino_lavadero');
      expect(accion?.estadoDestino).toBe('en_lavadero');
      expect(accion?.textoBoton).toContain('Confirmar Llegada');
    });

    it('lavado_terminado avanza a en_camino_regreso', () => {
      const accion = obtenerAccionSiguiente('lavado_terminado');
      expect(accion?.estadoDestino).toBe('en_camino_regreso');
      expect(accion?.textoBoton).toContain('Iniciar Ruta de Regreso');
    });

    it('en_camino_regreso avanza a vehiculo_entregado', () => {
      const accion = obtenerAccionSiguiente('en_camino_regreso');
      expect(accion?.estadoDestino).toBe('vehiculo_entregado');
      expect(accion?.textoBoton).toContain('Confirmar Entrega');
    });

    it.each(['en_lavadero', 'lavado_en_proceso', 'vehiculo_entregado', 'servicio_finalizado', 'cancelado'])(
      'estado «%s» no tiene acción siguiente directa del conductor',
      (estado) => {
        expect(obtenerAccionSiguiente(estado)).toBeNull();
      },
    );
  });

  describe('useTransicionServicio hook', () => {
    const mockServicio: any = {
      id: 'srv-100',
      estado: 'conductor_asignado',
      latitud_recogida: 5.0689,
      longitud_recogida: -75.5173,
      lavaderos: {
        id: 'lav-1',
        nombre: 'AutoSpa',
        latitud: 5.0560,
        longitud: -75.4890,
      },
    };

    it('devuelve accionSiguiente null si servicio es null', () => {
      const hook = useTransicionServicio(null);
      expect(hook.accionSiguiente).toBeNull();
    });

    it('devuelve la acción siguiente correspondiente al estado del servicio', () => {
      const hook = useTransicionServicio(mockServicio);
      expect(hook.accionSiguiente?.estadoDestino).toBe('en_camino_recogida');
    });

    it('ejecuta la transición con éxito y llama a onExito', async () => {
      vi.mocked(transicionarServicioConductor).mockResolvedValueOnce({
        ok: true,
        estado: 'en_camino_recogida',
      });
      const onExito = vi.fn();

      const hook = useTransicionServicio(
        mockServicio,
        { latitud: 5.0689, longitud: -75.5173 },
        onExito,
      );

      await hook.avanzarEstado();

      expect(transicionarServicioConductor).toHaveBeenCalledWith(
        'srv-100',
        'conductor_asignado',
        'en_camino_recogida',
      );
      expect(onExito).toHaveBeenCalled();
      expect(registrarUbicacionConductor).toHaveBeenCalledWith(
        expect.objectContaining({
          servicio_id: 'srv-100',
          latitud: 5.0689,
          longitud: -75.5173,
        }),
      );
    });

    it('muestra alerta si la transición falla en el backend', async () => {
      vi.mocked(transicionarServicioConductor).mockResolvedValueOnce({
        ok: false,
        mensajeError: 'Transición inválida desde conductor_asignado',
      });
      const onExito = vi.fn();

      const hook = useTransicionServicio(mockServicio, null, onExito);
      await hook.avanzarEstado();

      expect(onExito).not.toHaveBeenCalled();
      expect(Alert.alert).toHaveBeenCalledWith(
        'Transición no completada',
        'Transición inválida desde conductor_asignado',
      );
    });

    it('valida geofencing cuando el estado destino es en_lavadero y conductor está lejos', async () => {
      const servicioEnCaminoLavadero: any = {
        ...mockServicio,
        estado: 'en_camino_lavadero',
      };
      // Conductor ubicado a más de 50 metros del lavadero
      const ubicacionLejos = { latitud: 5.0800, longitud: -75.5200 };
      const onExito = vi.fn();

      const hook = useTransicionServicio(servicioEnCaminoLavadero, ubicacionLejos, onExito);
      await hook.avanzarEstado();

      expect(Alert.alert).toHaveBeenCalledWith(
        expect.stringContaining('Geofencing'),
        expect.stringContaining('metros del lavadero'),
        expect.any(Array),
      );
    });
  });
});
