import { useState, useCallback, type ComponentProps } from 'react';
import { Alert } from 'react-native';
import type { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ServicioActivoConductorDetalle } from '@/features/didit/infrastructure/didit-licencia-api';
import { registrarUbicacionConductor } from '@/features/didit/infrastructure/didit-licencia-api';
import {
  transicionarServicioConductor,
  confirmarEntregaConforme,
} from '../infrastructure/transicion-conductor.api';
import { estaCercaDelLavadero } from '../domain/geofencing';

export type IconoAccionConductor = ComponentProps<typeof MaterialCommunityIcons>['name'];

export interface AccionEstadoConductor {
  textoBoton: string;
  icono: IconoAccionConductor;
  estadoDestino: string;
  descripcion: string;
  colorFondo: string;
}

export function obtenerAccionSiguiente(estado: string): AccionEstadoConductor | null {
  switch (estado) {
    case 'conductor_asignado':
      return {
        textoBoton: 'Iniciar Ruta (En Camino)',
        icono: 'car-side',
        estadoDestino: 'en_camino_recogida',
        descripcion: 'Inicia el trayecto hacia el punto de recogida del cliente.',
        colorFondo: '#0284C7',
      };
    case 'en_camino_recogida':
      return {
        textoBoton: 'Llegué al Domicilio (Inspección)',
        icono: 'camera',
        estadoDestino: 'inspeccion_inicial',
        descripcion: 'Registra la llegada al punto y procede a inspeccionar el vehículo.',
        colorFondo: '#D97706',
      };
    case 'inspeccion_inicial':
      return {
        textoBoton: 'Hacia el Lavadero Aliado',
        icono: 'car-arrow-right',
        estadoDestino: 'en_camino_lavadero',
        descripcion: 'Finaliza inspección y traslada el vehículo al lavadero asignado.',
        colorFondo: '#0284C7',
      };
    case 'en_camino_lavadero':
      return {
        textoBoton: 'Confirmar Llegada (En Lavadero)',
        icono: 'storefront-check',
        estadoDestino: 'en_lavadero',
        descripcion: 'Confirma la entrada al establecimiento de lavado aliado.',
        colorFondo: '#059669',
      };
    case 'lavado_terminado':
      return {
        textoBoton: 'Iniciar Ruta de Regreso',
        icono: 'car-back',
        estadoDestino: 'en_camino_regreso',
        descripcion: 'Inicia el retorno para devolver el vehículo lavado al cliente.',
        colorFondo: '#0284C7',
      };
    case 'en_camino_regreso':
      return {
        textoBoton: 'Confirmar Entrega del Vehículo',
        icono: 'flag-checkered',
        estadoDestino: 'vehiculo_entregado',
        descripcion: 'Entrega finalizada de llaves y vehículo al cliente.',
        colorFondo: '#059669',
      };
    default:
      return null;
  }
}

export function useTransicionServicio(
  servicio: ServicioActivoConductorDetalle | null,
  ubicacionActual?: { latitud: number; longitud: number } | null,
  onExito?: () => void,
) {
  const [cargando, setCargando] = useState(false);

  const ejecutarCambio = useCallback(async (estadoEsperado: string, estadoDestino: string) => {
    if (!servicio) return;
    setCargando(true);
    try {
      // HU22: Si está entregando el vehículo, procesar confirmación conforme con GPS y acreditación de saldo
      if (estadoEsperado === 'en_camino_regreso' && estadoDestino === 'vehiculo_entregado') {
        const coord = ubicacionActual || {
          latitud: Number(servicio.latitud_recogida) || 5.0689,
          longitud: Number(servicio.longitud_recogida) || -75.5173,
        };
        const res = await confirmarEntregaConforme(servicio.id, coord);
        if (res.ok) {
          Alert.alert(
            '¡Servicio Finalizado!',
            'El vehículo ha sido entregado conforme al cliente. El servicio ha finalizado y el saldo se ha acumulado para tu nómina.',
          );
          onExito?.();
        } else {
          Alert.alert('No se pudo confirmar la entrega', res.mensajeError || 'Verifica que el cliente haya validado el reporte comparativo.');
        }
        return;
      }

      const res = await transicionarServicioConductor(servicio.id, estadoEsperado, estadoDestino);
      if (res.ok) {
        // Determinar coordenada geográfica correspondiente al nuevo hito del servicio
        const lav = Array.isArray(servicio.lavaderos) ? servicio.lavaderos[0] : servicio.lavaderos;
        const lavLat = lav?.latitud ? Number(lav.latitud) : 5.0560;
        const lavLng = lav?.longitud ? Number(lav.longitud) : -75.4890;

        let coordHito: { latitud: number; longitud: number } | null = null;
        if (
          estadoDestino === 'en_lavadero' ||
          estadoDestino === 'lavado_en_proceso' ||
          estadoDestino === 'lavado_terminado' ||
          estadoDestino === 'en_camino_regreso'
        ) {
          // El vehículo está o arranca el viaje de retorno desde el lavadero aliado
          coordHito = { latitud: lavLat, longitud: lavLng };
        } else if (
          estadoDestino === 'inspeccion_inicial' ||
          estadoDestino === 'en_camino_lavadero'
        ) {
          coordHito = {
            latitud: Number(servicio.latitud_recogida),
            longitud: Number(servicio.longitud_recogida),
          };
        } else if (
          estadoDestino === 'vehiculo_entregado' ||
          estadoDestino === 'servicio_finalizado'
        ) {
          coordHito = {
            latitud: Number(servicio.latitud_recogida),
            longitud: Number(servicio.longitud_recogida),
          };
        }

        const coordFinal = coordHito || ubicacionActual;
        if (coordFinal) {
          void registrarUbicacionConductor({
            latitud: coordFinal.latitud,
            longitud: coordFinal.longitud,
            servicio_id: servicio.id,
          }).catch(() => {});
        }
        onExito?.();
      } else {
        Alert.alert('Transición no completada', res.mensajeError || 'No se pudo actualizar el estado.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error de red.';
      Alert.alert('Error', msg);
    } finally {
      setCargando(false);
    }
  }, [servicio, onExito, ubicacionActual]);

  const avanzarEstado = useCallback(async () => {
    if (!servicio) return;
    const accion = obtenerAccionSiguiente(servicio.estado);
    if (!accion) return;

    // Validación de Geofencing para la llegada al lavadero (<50 metros)
    if (accion.estadoDestino === 'en_lavadero') {
      const lav = Array.isArray(servicio.lavaderos) ? servicio.lavaderos[0] : servicio.lavaderos;
      const lavLat = lav?.latitud;
      const lavLng = lav?.longitud;

      if (lavLat && lavLng && ubicacionActual) {
        const { estaCerca, distanciaMetros } = estaCercaDelLavadero(
          ubicacionActual,
          { latitud: Number(lavLat), longitud: Number(lavLng) },
        );

        if (!estaCerca) {
          const mensajeDistancia = `Tu ubicación actual está a ${distanciaMetros} metros del lavadero (requerido: menos de 50m). Por seguridad y control operativo, debes estar físicamente dentro del establecimiento para confirmar la llegada.`;
          if (!__DEV__) {
            Alert.alert('Llegada al Lavadero (Geofencing Requerido)', mensajeDistancia);
            return;
          }
          Alert.alert(
            'Llegada al Lavadero (Geofencing)',
            `${mensajeDistancia}\n\n[Modo Desarrollo: confirmación habilitada para pruebas]`,
            [
              { text: 'Cancelar', style: 'cancel' },
              {
                text: 'Confirmar (Solo Dev)',
                onPress: () => void ejecutarCambio(servicio.estado, accion.estadoDestino),
              },
            ],
          );
          return;
        }
      }
    }

    await ejecutarCambio(servicio.estado, accion.estadoDestino);
  }, [servicio, ubicacionActual, ejecutarCambio]);

  const accionSiguiente = servicio ? obtenerAccionSiguiente(servicio.estado) : null;

  return {
    cargando,
    accionSiguiente,
    avanzarEstado,
  };
}
