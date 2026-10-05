import * as Location from 'expo-location';
import type { Coordenadas } from '../domain/solicitud';

// UNA sola lectura de la ubicación, en primer plano y solo cuando la persona pulsa «Usar mi ubicación
// actual» (HU06, RF-03). Sin seguimiento (watchPositionAsync), sin segundo plano y sin geocodificación: la
// ubicación del cliente no se sigue ni se envía a ningún servicio de mapas. Las coordenadas nunca se
// registran: ni en logs ni en mensajes de error.

export type CodigoErrorUbicacion =
  | 'permiso_negado'
  | 'no_puede_preguntar'
  | 'gps_apagado'
  | 'tiempo_agotado'
  | 'desconocido';

export const MENSAJES_UBICACION: Record<CodigoErrorUbicacion, string> = {
  permiso_negado: 'Necesitamos tu ubicación para marcar el punto de recogida. Permite el acceso y vuelve a intentarlo',
  no_puede_preguntar:
    'El permiso de ubicación está desactivado. Actívalo en los ajustes del teléfono para continuar',
  gps_apagado: 'Tu ubicación está apagada. Actívala en el teléfono y vuelve a intentarlo',
  tiempo_agotado: 'No pudimos obtener tu ubicación a tiempo. Revisa tu señal y vuelve a intentarlo',
  desconocido: 'No pudimos obtener tu ubicación. Intenta de nuevo',
};

export class ErrorUbicacion extends Error {
  constructor(readonly codigo: CodigoErrorUbicacion) {
    super(MENSAJES_UBICACION[codigo]);
    this.name = 'ErrorUbicacion';
  }
}

export const TIEMPO_MAXIMO_MS = 15_000;

// Rechaza con `tiempo_agotado` si la promesa no responde a tiempo; siempre limpia su temporizador.
export function conTiempoMaximo<T>(promesa: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolver, rechazar) => {
    const temporizador = setTimeout(() => rechazar(new ErrorUbicacion('tiempo_agotado')), ms);
    promesa.then(
      (valor) => {
        clearTimeout(temporizador);
        resolver(valor);
      },
      (error: unknown) => {
        clearTimeout(temporizador);
        rechazar(error);
      },
    );
  });
}

// Traduce lo que lance expo-location a un error tipado y con mensaje en español (sin datos de la persona).
export function aErrorUbicacion(error: unknown): ErrorUbicacion {
  if (error instanceof ErrorUbicacion) return error;
  const codigo = (error as { code?: unknown } | null | undefined)?.code;
  if (codigo === 'E_LOCATION_SERVICES_DISABLED') return new ErrorUbicacion('gps_apagado');
  if (codigo === 'E_LOCATION_TIMEOUT') return new ErrorUbicacion('tiempo_agotado');
  return new ErrorUbicacion('desconocido');
}

export async function pedirUbicacionUnaVez(): Promise<Coordenadas> {
  try {
    const permiso = await Location.requestForegroundPermissionsAsync();
    if (permiso.status !== 'granted') {
      // Si el sistema ya no deja volver a preguntar, solo se arregla desde los ajustes del teléfono.
      throw new ErrorUbicacion(permiso.canAskAgain === false ? 'no_puede_preguntar' : 'permiso_negado');
    }
    if (!(await Location.hasServicesEnabledAsync())) throw new ErrorUbicacion('gps_apagado');

    const posicion = await conTiempoMaximo(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      TIEMPO_MAXIMO_MS,
    );
    const { latitude, longitude } = posicion.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new ErrorUbicacion('desconocido');
    return { latitud: latitude, longitud: longitude };
  } catch (error) {
    throw aErrorUbicacion(error);
  }
}
