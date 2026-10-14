import { useState, useCallback, useRef, useEffect } from 'react';
import type * as Location from 'expo-location';
import {
  solicitarPermisoUbicacion,
  obtenerPosicionActual,
  iniciarSuscripcionUbicacion,
  type CoordenadasConductor,
} from '../infrastructure/ubicacionConductor';

export interface UseGeolocalizacionConductorReturn {
  gpsActivo: boolean;
  ubicacion: CoordenadasConductor | null;
  cargandoGps: boolean;
  errorGps: string | null;
  activarGps: () => Promise<{ ok: boolean; mensajeError?: string; coordenadas?: CoordenadasConductor }>;
  detenerGps: () => void;
}

export function useGeolocalizacionConductor(): UseGeolocalizacionConductorReturn {
  const [gpsActivo, setGpsActivo] = useState<boolean>(false);
  const [ubicacion, setUbicacion] = useState<CoordenadasConductor | null>(null);
  const [cargandoGps, setCargandoGps] = useState<boolean>(false);
  const [errorGps, setErrorGps] = useState<string | null>(null);

  const suscripcionRef = useRef<Location.LocationSubscription | null>(null);

  const detenerGps = useCallback(() => {
    if (suscripcionRef.current) {
      suscripcionRef.current.remove();
      suscripcionRef.current = null;
    }
    setGpsActivo(false);
    setUbicacion(null);
  }, []);

  const activarGps = useCallback(async (): Promise<{ ok: boolean; mensajeError?: string; coordenadas?: CoordenadasConductor }> => {
    setCargandoGps(true);
    setErrorGps(null);

    try {
      const permiso = await solicitarPermisoUbicacion();
      if (!permiso.ok) {
        const mensaje = permiso.mensaje || 'No se concedieron los permisos de ubicación.';
        setErrorGps(mensaje);
        detenerGps();
        return { ok: false, mensajeError: mensaje };
      }

      // Obtener posición inicial
      const posInicial = await obtenerPosicionActual();
      if (posInicial) {
        setUbicacion(posInicial);
      }

      // Cancelar suscripción previa si existía
      if (suscripcionRef.current) {
        suscripcionRef.current.remove();
        suscripcionRef.current = null;
      }

      // Iniciar suscripción activa continua
      const sub = await iniciarSuscripcionUbicacion((nuevaPos) => {
        setUbicacion(nuevaPos);
      });

      if (sub) {
        suscripcionRef.current = sub;
      }

      setGpsActivo(true);
      return { ok: true, coordenadas: posInicial ?? undefined };
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error al activar el GPS.';
      setErrorGps(mensaje);
      detenerGps();
      return { ok: false, mensajeError: mensaje };
    } finally {
      setCargandoGps(false);
    }
  }, [detenerGps]);

  // Limpieza al desmontar el hook
  useEffect(() => {
    return () => {
      if (suscripcionRef.current) {
        suscripcionRef.current.remove();
        suscripcionRef.current = null;
      }
    };
  }, []);

  return {
    gpsActivo,
    ubicacion,
    cargandoGps,
    errorGps,
    activarGps,
    detenerGps,
  };
}
