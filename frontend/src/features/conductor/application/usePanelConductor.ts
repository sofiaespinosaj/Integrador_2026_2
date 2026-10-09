import { useState, useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/features/auth/application/AuthContext';
import { obtenerEstadoLicencia, type InfoEstadoLicencia } from '../domain/conductor';
import {
  actualizarDisponibilidadConductor,
  consultarServicioActivoConductor,
  consultarDetalleLicencia,
  registrarUbicacionConductor,
  type ConductorLicenciaDetalleResponse,
  type ServicioActivoConductorDetalle,
} from '@/features/didit/infrastructure/didit-licencia-api';
import { useGeolocalizacionConductor } from './useGeolocalizacionConductor';
import { abrirCanalConductor } from '../infrastructure/canalConductor';
import { mensajeDeError } from '@/core/api/client';

export interface ModalFeedback {
  titulo: string;
  descripcion: string;
}

export const ESTADOS_EN_CURSO_CONDUCTOR = [
  'conductor_asignado',
  'en_camino_recogida',
  'inspeccion_inicial',
  'en_camino_lavadero',
  'en_lavadero',
  'lavado_en_proceso',
  'lavado_terminado',
  'en_camino_regreso',
] as const;

export function usePanelConductor() {
  const { user } = useAuth();
  const [enLinea, setEnLinea] = useState<boolean>(false);
  const [actualizandoDisponibilidad, setActualizandoDisponibilidad] = useState<boolean>(false);
  const [modalContenido, setModalContenido] = useState<ModalFeedback | null>(null);
  const [servicioActivo, setServicioActivo] = useState<ServicioActivoConductorDetalle | null>(null);
  const [cargandoServicio, setCargandoServicio] = useState<boolean>(false);
  const [detalleLicencia, setDetalleLicencia] = useState<ConductorLicenciaDetalleResponse | null>(null);
  const [cargandoLicencia, setCargandoLicencia] = useState<boolean>(false);

  const { gpsActivo, ubicacion, cargandoGps, errorGps, activarGps, detenerGps } =
    useGeolocalizacionConductor();

  const infoLicencia: InfoEstadoLicencia = obtenerEstadoLicencia(user, detalleLicencia);

  const abrirModal = useCallback((titulo: string, descripcion: string) => {
    setModalContenido({ titulo, descripcion });
  }, []);

  const cerrarModal = useCallback(() => {
    setModalContenido(null);
  }, []);

  const cargarServicioActivo = useCallback(async () => {
    if (user?.role !== 'conductor') return;
    setCargandoServicio(true);
    try {
      const resp = await consultarServicioActivoConductor();
      setServicioActivo(resp.servicio);
      // Sincronizar estado de disponibilidad si el servidor reporta disponible
      if (resp.estado_disponibilidad === 'disponible' && !enLinea) {
        setEnLinea(true);
      }
    } catch {
      // Silencioso en caso de error de red puntual
    } finally {
      setCargandoServicio(false);
    }
  }, [user?.role, enLinea]);

  const cargarDetalleLicencia = useCallback(async () => {
    if (user?.role !== 'conductor') return;
    setCargandoLicencia(true);
    try {
      const resp = await consultarDetalleLicencia();
      setDetalleLicencia(resp);
    } catch {
      // Silencioso en caso de error de red puntual
    } finally {
      setCargandoLicencia(false);
    }
  }, [user?.role]);

  // Recarga reactiva en foco y al montar la pantalla
  useFocusEffect(
    useCallback(() => {
      void cargarServicioActivo();
      void cargarDetalleLicencia();
    }, [cargarServicioActivo, cargarDetalleLicencia]),
  );

  useEffect(() => {
    void cargarServicioActivo();
    void cargarDetalleLicencia();
  }, [cargarServicioActivo, cargarDetalleLicencia]);

  // HU11: Suscripción en tiempo real a cambios de estado del conductor mediante Supabase Realtime
  useEffect(() => {
    if (user?.role !== 'conductor' || !user?.id) return;
    let canalActivo: { cerrar: () => void } | null = null;

    abrirCanalConductor(user.id, () => {
      void cargarDetalleLicencia();
      void cargarServicioActivo();
    })
      .then((c) => {
        canalActivo = c;
      })
      .catch(() => {});

    return () => {
      canalActivo?.cerrar();
    };
  }, [user?.id, user?.role, cargarDetalleLicencia, cargarServicioActivo]);

  // Monitoreo de contingencia mientras el conductor está en estado "en_revision" (heartbeat)
  useEffect(() => {
    if (user?.role !== 'conductor') return;
    if (infoLicencia.estado !== 'en_revision') return;

    const interval = setInterval(() => {
      void cargarDetalleLicencia();
    }, 4000);

    return () => clearInterval(interval);
  }, [user?.role, infoLicencia.estado, cargarDetalleLicencia]);

  // HU11: Transmisión continua de telemetría GPS a la tabla `ubicaciones_conductor`
  const ultimaTransmisionRef = useRef<number>(0);
  useEffect(() => {
    if (!gpsActivo || !ubicacion) return;

    const ahora = Date.now();
    if (ahora - ultimaTransmisionRef.current >= 5000 || ultimaTransmisionRef.current === 0) {
      ultimaTransmisionRef.current = ahora;
      void registrarUbicacionConductor({
        latitud: ubicacion.latitud,
        longitud: ubicacion.longitud,
        servicio_id: servicioActivo?.id,
      }).catch(() => {});
    }
  }, [gpsActivo, ubicacion, servicioActivo?.id]);

  const servicioEnCurso = Boolean(
    servicioActivo &&
      ESTADOS_EN_CURSO_CONDUCTOR.includes(servicioActivo.estado as (typeof ESTADOS_EN_CURSO_CONDUCTOR)[number]),
  );

  const cambiarDisponibilidad = useCallback(async () => {
    // Si ya está en línea y quiere pausar disponibilidad
    if (enLinea) {
      if (servicioEnCurso) {
        abrirModal(
          'Servicio en curso activo',
          'Tienes un servicio asignado en proceso de traslado o atención. Por seguridad y trazabilidad del cliente, el GPS y tu estado en línea deben permanecer activos hasta que el vehículo sea entregado al cliente.',
        );
        return;
      }

      setActualizandoDisponibilidad(true);
      try {
        await actualizarDisponibilidadConductor(false);
        detenerGps();
        setEnLinea(false);
      } catch (err) {
        abrirModal('Disponibilidad no actualizada', mensajeDeError(err));
      } finally {
        setActualizandoDisponibilidad(false);
      }
      return;
    }

    // Quiere ponerse en línea: debe activar GPS primero (HU11)
    setActualizandoDisponibilidad(true);
    try {
      const resGps = await activarGps();
      if (!resGps.ok) {
        abrirModal(
          'GPS Requerido',
          resGps.mensajeError ||
            'Debes conceder los permisos de geolocalización y encender el GPS para poder ponerte en línea.',
        );
        return;
      }

      await actualizarDisponibilidadConductor(true);
      setEnLinea(true);
      void cargarServicioActivo();

      // Transmitir posición inicial inmediatamente a ubicaciones_conductor
      if (ubicacion) {
        void registrarUbicacionConductor({
          latitud: ubicacion.latitud,
          longitud: ubicacion.longitud,
          servicio_id: servicioActivo?.id,
        }).catch(() => {});
      }
    } catch (err) {
      detenerGps();
      abrirModal('Disponibilidad no actualizada', mensajeDeError(err));
    } finally {
      setActualizandoDisponibilidad(false);
    }
  }, [enLinea, servicioEnCurso, activarGps, detenerGps, abrirModal, cargarServicioActivo, ubicacion, servicioActivo?.id]);

  return {
    user,
    infoLicencia,
    enLinea,
    gpsActivo,
    ubicacion,
    servicioActivo,
    servicioEnCurso,
    cargandoServicio,
    cargandoGps,
    errorGps,
    actualizandoDisponibilidad,
    cambiarDisponibilidad,
    cargarServicioActivo,
    modalVisible: modalContenido !== null,
    modalContenido,
    abrirModal,
    cerrarModal,
    detalleLicencia,
    cargandoLicencia,
    cargarDetalleLicencia,
  };
}
