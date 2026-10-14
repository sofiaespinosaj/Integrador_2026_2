import * as Location from 'expo-location';

export type EstadoPermisoGps = 'concedido' | 'denegado' | 'apagado' | 'error';

export interface CoordenadasConductor {
  latitud: number;
  longitud: number;
  altitud?: number | null;
  velocidad?: number | null;
  timestamp: number;
}

export interface ResultadoPermisoGps {
  ok: boolean;
  estado: EstadoPermisoGps;
  mensaje?: string;
}

/**
 * Verifica si los servicios de localización (GPS) del teléfono están encendidos.
 */
export async function verificarGpsHabilitado(): Promise<boolean> {
  try {
    return await Location.hasServicesEnabledAsync();
  } catch {
    return false;
  }
}

/**
 * Comprueba el estado actual de los permisos sin mostrar diálogo al usuario.
 */
export async function verificarPermisoUbicacion(): Promise<ResultadoPermisoGps> {
  try {
    const habilitado = await verificarGpsHabilitado();
    if (!habilitado) {
      return {
        ok: false,
        estado: 'apagado',
        mensaje: 'La ubicación del teléfono está desactivada. Activa el GPS para continuar.',
      };
    }

    const { status } = await Location.getForegroundPermissionsAsync();
    if (status === 'granted') {
      return { ok: true, estado: 'concedido' };
    }

    return {
      ok: false,
      estado: 'denegado',
      mensaje: 'LavaCarTi requiere acceso a tu ubicación para activar tu disponibilidad.',
    };
  } catch (error) {
    return {
      ok: false,
      estado: 'error',
      mensaje: 'No se pudo verificar el estado del GPS.',
    };
  }
}

/**
 * Solicita activamente los permisos de ubicación al conductor en primer plano.
 */
export async function solicitarPermisoUbicacion(): Promise<ResultadoPermisoGps> {
  try {
    const habilitado = await verificarGpsHabilitado();
    if (!habilitado) {
      return {
        ok: false,
        estado: 'apagado',
        mensaje: 'El GPS de tu dispositivo está apagado. Por favor enciéndelo en los ajustes.',
      };
    }

    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status === 'granted') {
      return { ok: true, estado: 'concedido' };
    }

    return {
      ok: false,
      estado: 'denegado',
      mensaje: 'Permiso de ubicación denegado. Es indispensable para recibir viajes y transmitir tu posición.',
    };
  } catch (error) {
    return {
      ok: false,
      estado: 'error',
      mensaje: 'Ocurrió un error al solicitar los permisos de ubicación.',
    };
  }
}

/**
 * Obtiene la posición actual inmediata del conductor con precisión equilibrada.
 */
export async function obtenerPosicionActual(): Promise<CoordenadasConductor | null> {
  try {
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return {
      latitud: pos.coords.latitude,
      longitud: pos.coords.longitude,
      altitud: pos.coords.altitude,
      velocidad: pos.coords.speed,
      timestamp: pos.timestamp,
    };
  } catch {
    return null;
  }
}

/**
 * Inicia la suscripción continua de ubicación para el recorrido (HU11).
 * Reporta cambios cada 5 metros o cada 5 segundos para optimizar batería y datos.
 */
export async function iniciarSuscripcionUbicacion(
  onUbicacion: (pos: CoordenadasConductor) => void,
): Promise<Location.LocationSubscription | null> {
  try {
    const permiso = await verificarPermisoUbicacion();
    if (!permiso.ok) return null;

    return await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: 5000,
        distanceInterval: 5,
      },
      (pos) => {
        onUbicacion({
          latitud: pos.coords.latitude,
          longitud: pos.coords.longitude,
          altitud: pos.coords.altitude,
          velocidad: pos.coords.speed,
          timestamp: pos.timestamp,
        });
      },
    );
  } catch {
    return null;
  }
}
