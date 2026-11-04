import { useState, useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/features/auth/application/AuthContext';
import { ESTADOS_EN_CURSO_CONDUCTOR, idServicioParaUbicacion, obtenerEstadoLicencia, type InfoEstadoLicencia } from '../domain/conductor';
import {
  actualizarDisponibilidadConductor,
  consultarServicioActivoConductor,
  consultarDetalleLicencia,
  registrarUbicacionConductor,
  type ConductorLicenciaDetalleResponse,
  type ServicioActivoConductorDetalle,
} from '@/features/didit/infrastructure/didit-licencia-api';
import { useGeolocalizacionConductor } from './useGeolocalizacionConductor';
import { abrirCanalConductor, abrirCanalServiciosConductor } from '../infrastructure/canalConductor';
import {
  consultarMisGananciasConductor,
  type ResumenGananciasConductor,
} from '../infrastructure/transicion-conductor.api';
import { mensajeDeError } from '@/core/api/client';

export interface ModalFeedback {
  titulo: string;
  descripcion: string;
}

// Se conserva la exportación desde aquí (la lista vive en el dominio).
export { ESTADOS_EN_CURSO_CONDUCTOR };

export function usePanelConductor() {
  const { user } = useAuth();
  const [enLinea, setEnLinea] = useState<boolean>(false);
  const [actualizandoDisponibilidad, setActualizandoDisponibilidad] = useState<boolean>(false);
  const [modalContenido, setModalContenido] = useState<ModalFeedback | null>(null);
  const [servicioActivo, setServicioActivo] = useState<ServicioActivoConductorDetalle | null>(null);
  // HU29: el id en `conductores` (el `conductor_id` de los servicios), que ya devuelve la consulta de servicio activo.
  const [conductorId, setConductorId] = useState<string | null>(null);
  const [cargandoServicio, setCargandoServicio] = useState<boolean>(false);
  const [detalleLicencia, setDetalleLicencia] = useState<ConductorLicenciaDetalleResponse | null>(null);
  const [cargandoLicencia, setCargandoLicencia] = useState<boolean>(false);
  const [ganancias, setGanancias] = useState<ResumenGananciasConductor | null>(null);
  const [cargandoGanancias, setCargandoGanancias] = useState<boolean>(false);

  const { gpsActivo, ubicacion, cargandoGps, errorGps, activarGps, detenerGps } =
    useGeolocalizacionConductor();

  // HU29: la posición se liga solo a un servicio en curso (no a uno que el cliente canceló).
  const servicioIdUbicacion = idServicioParaUbicacion(servicioActivo);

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
      setConductorId(resp.conductor_id ?? null);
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

  const cargarGanancias = useCallback(async () => {
    if (user?.role !== 'conductor') return;
    setCargandoGanancias(true);
    try {
      const resp = await consultarMisGananciasConductor();
      setGanancias(resp);
    } catch {
      // Silencioso
    } finally {
      setCargandoGanancias(false);
    }
  }, [user?.role]);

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
      void cargarGanancias();
    }, [cargarServicioActivo, cargarDetalleLicencia, cargarGanancias]),
  );


  // HU11: Suscripción en tiempo real a cambios de estado del conductor mediante Supabase Realtime
  useEffect(() => {
    if (user?.role !== 'conductor' || !user?.id) return;
    let canalActivo: { cerrar: () => void } | null = null;

    abrirCanalConductor(user.id, () => {
      void cargarDetalleLicencia();
      void cargarServicioActivo();
      void cargarGanancias();
    })
      .then((c) => {
        canalActivo = c;
      })
      .catch(() => {});

    return () => {
      canalActivo?.cerrar();
    };
  }, [user?.id, user?.role, cargarDetalleLicencia, cargarServicioActivo, cargarGanancias]);

  // HU29: cambios de los servicios del conductor en vivo (p. ej. el cliente cancela): releer el servicio activo. El contenido
  // del evento (trae la dirección) no se usa; si el canal falla se ignora y el panel se actualiza en la siguiente carga.
  useEffect(() => {
    if (user?.role !== 'conductor' || !conductorId) return;
    let canalActivo: { cerrar: () => void } | null = null;
    let cerrado = false;

    abrirCanalServiciosConductor(conductorId, () => {
      void cargarServicioActivo();
      void cargarGanancias();
    })
      .then((c) => {
        if (cerrado) c.cerrar();
        else canalActivo = c;
      })
      .catch(() => {});

    return () => {
      cerrado = true;
      canalActivo?.cerrar();
    };
  }, [user?.role, conductorId, cargarServicioActivo, cargarGanancias]);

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
        servicio_id: servicioIdUbicacion,
      }).catch(() => {});
    }
  }, [gpsActivo, ubicacion, servicioIdUbicacion]);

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
      const posAEnviar = resGps.coordenadas || ubicacion;
      if (posAEnviar) {
        void registrarUbicacionConductor({
          latitud: posAEnviar.latitud,
          longitud: posAEnviar.longitud,
          servicio_id: servicioIdUbicacion,
        }).catch(() => {});
      }
    } catch (err) {
      detenerGps();
      abrirModal('Disponibilidad no actualizada', mensajeDeError(err));
    } finally {
      setActualizandoDisponibilidad(false);
    }
  }, [enLinea, servicioEnCurso, activarGps, detenerGps, abrirModal, cargarServicioActivo, ubicacion, servicioIdUbicacion]);

  return {
    user,
    infoLicencia,
    enLinea,
    gpsActivo,
    ubicacion,
    servicioActivo,
    servicioEnCurso,
    conductorId,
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
    ganancias,
    cargandoGanancias,
    cargarGanancias,
  };
}
