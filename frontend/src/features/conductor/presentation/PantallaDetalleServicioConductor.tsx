import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useAvanceInspeccionFinal } from '@/features/inspeccion/application/useAvanceInspeccionFinal';
import { destinoDeInspeccionFinal, estadoBotonEntrega } from '@/features/inspeccion/domain/inspeccionFinal';
// HU19: la entrega exige además el reporte comparativo validado por el cliente o resuelto por administración.
import { useComprobacionReporteComparativo } from '@/features/reporte-comparativo/application/useComprobacionReporteComparativo';
import { estadoEntregaConReporte } from '@/features/reporte-comparativo/domain/entrega';
import { FondoLavado } from '@/core/ui/FondoLavado';
import type { ServicioActivoConductorDetalle } from '@/features/didit/infrastructure/didit-licencia-api';
import { registrarUbicacionConductor } from '@/features/didit/infrastructure/didit-licencia-api';
import { BotonAccesoChat } from '@/features/chat/presentation/BotonAccesoChat';
import { useTransicionServicio } from '../application/useTransicionServicio';
import { useGeolocalizacionConductor } from '../application/useGeolocalizacionConductor';
import { consultarRutaMapbox } from '@/features/servicios/infrastructure/mapbox-directions';
import { ModalPreviewEvidencia } from './ModalPreviewEvidencia';
import { ModalVisorEvidencias } from './ModalVisorEvidencias';
import {
  capturarFotoEvidencia,
  seleccionarFotoEvidencia,
  capturarVideoEvidencia,
  seleccionarVideoEvidencia,
  subirEvidenciaLavadero,
  registrarLlegadaLavadero,
  iniciarLavadoServicio,
  registrarEvidenciaAdicional,
  finalizarLavadoServicio,
  consultarEvidenciasLavado,
  obtenerMensajeErrorApi,
  type EvidenciaLavadoItem,
} from '../infrastructure/conductor-lavadero.api';
import { obtenerLiquidacionServicio } from '../domain/conductor-liquidacion';

interface PantallaDetalleServicioConductorProps {
  servicio: ServicioActivoConductorDetalle;
  onVolver: () => void;
  ubicacionActual?: { latitud: number; longitud: number } | null;
  onTransicionExitosa?: () => void;
}

const MAX_FOTOS = 8;
const META_VIDEOS = 2;

function obtenerVehiculo(servicio: ServicioActivoConductorDetalle) {
  const v = Array.isArray(servicio.vehiculos) ? servicio.vehiculos[0] : servicio.vehiculos;
  return {
    placa: v?.placa || 'COLOMBIA',
    marca: v?.marca || 'Vehículo',
    linea: v?.linea || 'en traslado',
  };
}

function obtenerClienteNombre(servicio: ServicioActivoConductorDetalle) {
  const c = Array.isArray(servicio.clientes) ? servicio.clientes[0] : servicio.clientes;
  if (!c) return 'Cliente LavaCar';
  const nombreCompleto = `${c.nombre ?? ''} ${c.apellido ?? ''}`.trim();
  return nombreCompleto || 'Cliente LavaCar';
}

function obtenerTipoLavadoNombre(servicio: ServicioActivoConductorDetalle) {
  const t = Array.isArray(servicio.tipos_lavado) ? servicio.tipos_lavado[0] : servicio.tipos_lavado;
  return t?.nombre || 'Lavado Express';
}

function obtenerLavadero(servicio: ServicioActivoConductorDetalle) {
  const l = Array.isArray(servicio.lavaderos) ? servicio.lavaderos[0] : servicio.lavaderos;
  return {
    nombre: l?.nombre || 'Lavadero Aliado',
    direccion: l?.direccion || 'Asignación automática cercana',
  };
}

function formatearEstado(estado: string): { texto: string; icono: keyof typeof MaterialCommunityIcons.glyphMap; color: string; fondo: string } {
  switch (estado) {
    case 'conductor_asignado':
      return { texto: 'Conductor asignado', icono: 'account-check', color: '#0284C7', fondo: '#E0F2FE' };
    case 'en_camino_recogida':
      return { texto: 'En camino a recogida', icono: 'car-side', color: '#0284C7', fondo: '#E0F2FE' };
    case 'inspeccion_inicial':
      return { texto: 'Inspección del vehículo', icono: 'camera-outline', color: '#D97706', fondo: '#FEF3C7' };
    case 'en_camino_lavadero':
      return { texto: 'Hacia el lavadero', icono: 'car-arrow-right', color: '#0284C7', fondo: '#E0F2FE' };
    case 'en_lavadero':
      return { texto: 'En el lavadero', icono: 'store-marker-outline', color: '#D97706', fondo: '#FEF3C7' };
    case 'lavado_en_proceso':
      return { texto: 'Lavado en proceso', icono: 'water', color: '#2563EB', fondo: '#DBEAFE' };
    case 'lavado_terminado':
      return { texto: 'Lavado completado', icono: 'check-decagram', color: '#059669', fondo: '#D1FAE5' };
    case 'en_camino_regreso':
      return { texto: 'En camino de regreso al cliente', icono: 'car-back', color: '#059669', fondo: '#D1FAE5' };
    case 'vehiculo_entregado':
    case 'servicio_finalizado':
      return { texto: 'Servicio finalizado', icono: 'check-circle-outline', color: '#059669', fondo: '#D1FAE5' };
    case 'cancelado':
      return { texto: 'Servicio cancelado', icono: 'close-circle-outline', color: '#DC2626', fondo: '#FEE2E2' };
    default:
      return { texto: estado.replace(/_/g, ' '), icono: 'car-connected', color: '#0284C7', fondo: '#E0F2FE' };
  }
}

const ESTADOS_EN_MOVIMIENTO = [
  'conductor_asignado',
  'en_camino_recogida',
  'en_camino_lavadero',
  'en_camino_regreso',
];

export function PantallaDetalleServicioConductor({
  servicio,
  onVolver,
  ubicacionActual,
  onTransicionExitosa,
}: PantallaDetalleServicioConductorProps) {
  const { gpsActivo, ubicacion, activarGps, detenerGps } = useGeolocalizacionConductor();

  // Estados locales para HU16: evidencias continuas y finalización
  const [evidencias, setEvidencias] = React.useState<EvidenciaLavadoItem[]>([]);
  const [cargandoEvidencias, setCargandoEvidencias] = React.useState(false);
  const [errorEvidencias, setErrorEvidencias] = React.useState<string | null>(null);
  const [ejecutandoAccion, setEjecutandoAccion] = React.useState(false);

  // Estados para modal de preview y subida
  const [modalPreviewVisible, setModalPreviewVisible] = React.useState(false);
  const [fotoCapturadaUri, setFotoCapturadaUri] = React.useState<string | null>(null);
  const [subiendoEvidencia, setSubiendoEvidencia] = React.useState(false);
  const [accionEvidenciaPendiente, setAccionEvidenciaPendiente] = React.useState<
    'iniciar_lavado' | 'evidencia_adicional' | 'finalizar_lavado' | null
  >(null);
  const [tipoEvidenciaPendiente, setTipoEvidenciaPendiente] = React.useState<'foto' | 'video'>('foto');

  // HU16: Timestamp de ingreso al lavadero aliado
  const [horaIngresoLavadero, setHoraIngresoLavadero] = React.useState<string | null>(null);

  // Visor interactivo de evidencias a pantalla completa
  const [modalVisorVisible, setModalVisorVisible] = React.useState(false);
  const [indiceVisorEvidencias, setIndiceVisorEvidencias] = React.useState(0);

  const handleAbrirVisorEvidencias = (indice: number = 0) => {
    setIndiceVisorEvidencias(indice);
    setModalVisorVisible(true);
  };

  // Activar GPS automáticamente al entrar a la pantalla si el servicio está en ruta
  React.useEffect(() => {
    if (ESTADOS_EN_MOVIMIENTO.includes(servicio.estado)) {
      void activarGps();
    }
    return () => {
      detenerGps();
    };
  }, [servicio.estado, activarGps, detenerGps]);

  // Carga de historial de evidencias del servicio
  const cargarEvidencias = React.useCallback(async () => {
    setCargandoEvidencias(true);
    setErrorEvidencias(null);
    try {
      const items = await consultarEvidenciasLavado(servicio.id);
      setEvidencias(items);
    } catch (err) {
      setErrorEvidencias(obtenerMensajeErrorApi(err, 'No se pudieron cargar las evidencias.'));
    } finally {
      setCargandoEvidencias(false);
    }
  }, [servicio.id]);

  React.useEffect(() => {
    let activo = true;
    if (
      servicio.estado === 'lavado_en_proceso' ||
      servicio.estado === 'lavado_terminado' ||
      servicio.estado === 'en_camino_regreso' ||
      servicio.estado === 'vehiculo_entregado' ||
      servicio.estado === 'servicio_finalizado'
    ) {
      consultarEvidenciasLavado(servicio.id)
        .then((items) => {
          if (activo) {
            setEvidencias(items);
            setErrorEvidencias(null);
          }
        })
        .catch((err) => {
          if (activo) {
            setErrorEvidencias(obtenerMensajeErrorApi(err, 'No se pudieron cargar las evidencias.'));
          }
        })
        .finally(() => {
          if (activo) {
            setCargandoEvidencias(false);
          }
        });
    }
    return () => {
      activo = false;
    };
  }, [servicio.id, servicio.estado]);

  // Simulación de avance GPS para pruebas sin desplazamiento físico (Expo Go)
  const [simulandoGps, setSimulandoGps] = React.useState(false);
  const [progresoGps, setProgresoGps] = React.useState(0);
  const simGpsTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  // Transmisión continua de telemetría GPS del conductor al backend cada 4 segundos
  const ultimaTransmisionRef = React.useRef<number>(0);
  React.useEffect(() => {
    if (!ubicacion || !ESTADOS_EN_MOVIMIENTO.includes(servicio.estado) || simulandoGps) return;

    const ahora = Date.now();
    if (ahora - ultimaTransmisionRef.current >= 4000 || ultimaTransmisionRef.current === 0) {
      ultimaTransmisionRef.current = ahora;
      void registrarUbicacionConductor({
        latitud: ubicacion.latitud,
        longitud: ubicacion.longitud,
        servicio_id: servicio.id,
      }).catch(() => { });
    }
  }, [ubicacion, servicio.estado, servicio.id, simulandoGps]);

  const detenerSimulacionGps = React.useCallback(() => {
    if (simGpsTimerRef.current) {
      clearInterval(simGpsTimerRef.current);
      simGpsTimerRef.current = null;
    }
    setSimulandoGps(false);
  }, []);

  const iniciarSimulacionGps = React.useCallback(async () => {
    let origLat = ubicacion?.latitud ?? (ubicacionActual?.latitud || 5.0689);
    let origLng = ubicacion?.longitud ?? (ubicacionActual?.longitud || -75.5173);
    let destLat = Number(servicio.latitud_recogida);
    let destLng = Number(servicio.longitud_recogida);

    const lav = Array.isArray(servicio.lavaderos) ? servicio.lavaderos[0] : servicio.lavaderos;
    const lavLat = lav?.latitud ? Number(lav.latitud) : 5.056;
    const lavLng = lav?.longitud ? Number(lav.longitud) : -75.489;

    if (servicio.estado === 'en_camino_recogida' || servicio.estado === 'conductor_asignado') {
      destLat = Number(servicio.latitud_recogida);
      destLng = Number(servicio.longitud_recogida);
    } else if (servicio.estado === 'en_camino_lavadero') {
      origLat = Number(servicio.latitud_recogida);
      origLng = Number(servicio.longitud_recogida);
      destLat = lavLat;
      destLng = lavLng;
    } else if (servicio.estado === 'en_camino_regreso') {
      origLat = lavLat;
      origLng = lavLng;
      destLat = Number(servicio.latitud_recogida);
      destLng = Number(servicio.longitud_recogida);
    }

    const ruta = await consultarRutaMapbox(
      { latitud: origLat, longitud: origLng },
      { latitud: destLat, longitud: destLng },
    );

    if (!ruta?.coordenadasGeoJson || ruta.coordenadasGeoJson.length < 2) {
      Alert.alert('Simulación no disponible', 'No se pudo trazar la ruta hacia el destino.');
      return;
    }

    const coords = ruta.coordenadasGeoJson;
    const numPasos = Math.min(22, Math.max(8, Math.floor(coords.length / 2)));
    const pasoIndex = Math.max(1, Math.floor(coords.length / numPasos));

    let paso = 0;
    setSimulandoGps(true);
    setProgresoGps(0);

    const coord0 = coords[0];
    void registrarUbicacionConductor({
      latitud: coord0[1],
      longitud: coord0[0],
      servicio_id: servicio.id,
    }).catch(() => { });

    if (simGpsTimerRef.current) clearInterval(simGpsTimerRef.current);

    simGpsTimerRef.current = setInterval(() => {
      paso++;
      const idx = Math.min(paso * pasoIndex, coords.length - 1);
      const coord = coords[idx];
      const pct = Math.round((idx / (coords.length - 1)) * 100);
      setProgresoGps(pct);

      void registrarUbicacionConductor({
        latitud: coord[1],
        longitud: coord[0],
        servicio_id: servicio.id,
      }).catch(() => { });

      if (idx >= coords.length - 1) {
        if (simGpsTimerRef.current) clearInterval(simGpsTimerRef.current);
        simGpsTimerRef.current = null;
        setSimulandoGps(false);
        Alert.alert('¡Destino alcanzado!', 'La simulación GPS ha llegado al destino.');
      }
    }, 2500);
  }, [servicio, ubicacion, ubicacionActual]);

  React.useEffect(() => {
    return () => {
      if (simGpsTimerRef.current) clearInterval(simGpsTimerRef.current);
    };
  }, []);

  const ubicacionEfectiva = ubicacion
    ? { latitud: ubicacion.latitud, longitud: ubicacion.longitud }
    : ubicacionActual ?? null;

  const { cargando, accionSiguiente, avanzarEstado } = useTransicionServicio(
    servicio,
    ubicacionEfectiva,
    onTransicionExitosa,
  );

  // HU18: «Confirmar Entrega del Vehículo» FALLA CERRADO. Solo se habilita con la inspección final comprobada y cerrada; si no se pudo
  // comprobar o está en curso, queda deshabilitado. Es una ayuda de interfaz: el candado real es el del backend (ES425).
  const avanceFinal = useAvanceInspeccionFinal(servicio.id, servicio.estado);
  const entregaDeLaFinal = accionSiguiente?.estadoDestino === 'vehiculo_entregado' ? estadoBotonEntrega(avanceFinal.comprobacion, avanceFinal.avance) : null;
  // HU19: además de la final cerrada, el reporte comparativo validado o resuelto. Falla cerrado; el candado real es el del backend y ES426.
  const reporteComparativo = useComprobacionReporteComparativo(servicio.id, servicio.estado === 'en_camino_regreso');
  const entrega = entregaDeLaFinal ? estadoEntregaConReporte(entregaDeLaFinal, reporteComparativo.comprobacion, reporteComparativo.estado) : null;
  const entregaBloqueada = entrega !== null && !entrega.habilitado;
  const destinoFinal = destinoDeInspeccionFinal(servicio);

  // HU16: Registrar llegada al lavadero
  const handleRegistrarLlegadaLavadero = async () => {
    setEjecutandoAccion(true);
    try {
      const res = await registrarLlegadaLavadero(servicio.id);
      if (res.fechaHoraIngreso || res.timestamp) {
        setHoraIngresoLavadero(res.fechaHoraIngreso || res.timestamp || new Date().toISOString());
      }
      Alert.alert(
        '¡Llegada confirmada!',
        'Has registrado tu llegada al lavadero aliado. Ahora procede a tomar la fotografía de evidencia para iniciar el lavado.',
      );
      onTransicionExitosa?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo registrar la llegada al lavadero.';
      Alert.alert('Error', msg);
    } finally {
      setEjecutandoAccion(false);
    }
  };

  // HU16: Apertura de cámara/galería para iniciar lavado (estado: en_lavadero)
  const handleAbrirCamaraIniciarLavado = async () => {
    try {
      const uri = await capturarFotoEvidencia();
      if (uri) {
        setFotoCapturadaUri(uri);
        setTipoEvidenciaPendiente('foto');
        setAccionEvidenciaPendiente('iniciar_lavado');
        setModalPreviewVisible(true);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al acceder a la cámara';
      Alert.alert('Cámara no disponible', msg);
    }
  };

  const handleAbrirGaleriaIniciarLavado = async () => {
    try {
      const uri = await seleccionarFotoEvidencia();
      if (uri) {
        setFotoCapturadaUri(uri);
        setTipoEvidenciaPendiente('foto');
        setAccionEvidenciaPendiente('iniciar_lavado');
        setModalPreviewVisible(true);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al seleccionar imagen';
      Alert.alert('Galería no disponible', msg);
    }
  };

  // HU16: Subir fotos y videos continuos durante lavado_en_proceso
  const totalFotos = evidencias.filter((e) => e.tipo === 'foto').length;
  const totalVideos = evidencias.filter((e) => e.tipo === 'video').length;

  const handleTomarFotoAdicional = async () => {
    if (totalFotos >= MAX_FOTOS) {
      Alert.alert('Límite de fotos alcanzado', `Ya has subido el límite máximo de ${MAX_FOTOS} fotografías.`);
      return;
    }
    try {
      const uri = await capturarFotoEvidencia();
      if (uri) {
        setFotoCapturadaUri(uri);
        setTipoEvidenciaPendiente('foto');
        setAccionEvidenciaPendiente('evidencia_adicional');
        setModalPreviewVisible(true);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al capturar fotografía';
      Alert.alert('Cámara no disponible', msg);
    }
  };

  const handleSeleccionarFotoAdicional = async () => {
    if (totalFotos >= MAX_FOTOS) {
      Alert.alert('Límite de fotos alcanzado', `Ya has subido el límite máximo de ${MAX_FOTOS} fotografías.`);
      return;
    }
    try {
      const uri = await seleccionarFotoEvidencia();
      if (uri) {
        setFotoCapturadaUri(uri);
        setTipoEvidenciaPendiente('foto');
        setAccionEvidenciaPendiente('evidencia_adicional');
        setModalPreviewVisible(true);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al seleccionar fotografía';
      Alert.alert('Galería no disponible', msg);
    }
  };

  const handleGrabarVideoAdicional = async () => {
    try {
      const uri = await capturarVideoEvidencia();
      if (uri) {
        setFotoCapturadaUri(uri);
        setTipoEvidenciaPendiente('video');
        setAccionEvidenciaPendiente('evidencia_adicional');
        setModalPreviewVisible(true);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al grabar video';
      Alert.alert('Cámara no disponible', msg);
    }
  };

  const handleSeleccionarVideoAdicional = async () => {
    try {
      const uri = await seleccionarVideoEvidencia();
      if (uri) {
        setFotoCapturadaUri(uri);
        setTipoEvidenciaPendiente('video');
        setAccionEvidenciaPendiente('evidencia_adicional');
        setModalPreviewVisible(true);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al seleccionar video';
      Alert.alert('Galería no disponible', msg);
    }
  };

  // HU16: Finalizar lavado con fotografía obligatoria de vehículo terminado
  const handlePulsarFinalizarLavado = () => {
    Alert.alert(
      'Finalizar Proceso de Lavado',
      'Para finalizar el lavado y habilitar la ruta de regreso al cliente, debes tomar la fotografía final del vehículo terminado y limpio.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Abrir Cámara y Finalizar',
          style: 'default',
          onPress: async () => {
            try {
              const uri = await capturarFotoEvidencia();
              if (uri) {
                setFotoCapturadaUri(uri);
                setTipoEvidenciaPendiente('foto');
                setAccionEvidenciaPendiente('finalizar_lavado');
                setModalPreviewVisible(true);
              }
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : 'Error al abrir la cámara';
              Alert.alert('Cámara no disponible', msg);
            }
          },
        },
      ],
    );
  };

  // Confirmación y subida del medio capturado en ModalPreviewEvidencia
  const handleConfirmarSubidaMedio = async () => {
    if (!fotoCapturadaUri || !accionEvidenciaPendiente) return;
    setSubiendoEvidencia(true);
    try {
      const rutaArchivo = await subirEvidenciaLavadero(servicio.id, fotoCapturadaUri, tipoEvidenciaPendiente);

      if (accionEvidenciaPendiente === 'iniciar_lavado') {
        await iniciarLavadoServicio(servicio.id, [
          {
            archivoPath: rutaArchivo,
            tipo: 'foto',
            nota: 'Vehículo recibido en lavadero aliado',
          },
        ]);
        await cargarEvidencias();
        Alert.alert('¡Lavado iniciado!', 'El servicio ha cambiado a estado de lavado en proceso.');
        setModalPreviewVisible(false);
        setFotoCapturadaUri(null);
        setAccionEvidenciaPendiente(null);
        onTransicionExitosa?.();
      } else if (accionEvidenciaPendiente === 'evidencia_adicional') {
        const nota =
          tipoEvidenciaPendiente === 'video'
            ? `Video de lavado #${totalVideos + 1}`
            : `Fotografía de lavado #${totalFotos + 1}`;
        const res = await registrarEvidenciaAdicional(servicio.id, {
          archivoPath: rutaArchivo,
          tipo: tipoEvidenciaPendiente,
          nota,
        });
        setEvidencias((prev) => [...prev, res.evidencia]);
        void cargarEvidencias();
        Alert.alert(
          'Evidencia registrada',
          `Se ha guardado la ${tipoEvidenciaPendiente === 'video' ? 'grabación de video' : 'fotografía'} exitosamente.`,
        );
        setModalPreviewVisible(false);
        setFotoCapturadaUri(null);
        setAccionEvidenciaPendiente(null);
      } else if (accionEvidenciaPendiente === 'finalizar_lavado') {
        await finalizarLavadoServicio(servicio.id, {
          archivoPath: rutaArchivo,
          tipo: 'foto',
          nota: 'Vehículo terminado - Listo para entrega',
        });
        await cargarEvidencias();
        Alert.alert(
          '¡Lavado completado!',
          'El lavado ha sido finalizado exitosamente. Ya puedes iniciar el viaje de regreso para entregar el vehículo al cliente.',
        );
        setModalPreviewVisible(false);
        setFotoCapturadaUri(null);
        setAccionEvidenciaPendiente(null);
        onTransicionExitosa?.();
      }
    } catch (err: unknown) {
      const msg = obtenerMensajeErrorApi(err, 'No se pudo procesar la evidencia');
      Alert.alert('Error al registrar evidencia', msg);
    } finally {
      setSubiendoEvidencia(false);
    }
  };

  const vehiculo = obtenerVehiculo(servicio);
  const clienteNombre = obtenerClienteNombre(servicio);
  const tipoLavado = obtenerTipoLavadoNombre(servicio);
  const lavadero = obtenerLavadero(servicio);
  const estadoInfo = formatearEstado(servicio.estado);

  const {
    precioTotal,
    porcentaje: porcentajeConductor,
    gananciaMonto,
  } = obtenerLiquidacionServicio(servicio);

  const formatearDinero = (monto: number) =>
    new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(monto);

  const fechaRecogida = servicio.fecha_hora_recogida
    ? new Date(servicio.fecha_hora_recogida).toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
    : '';

  // Formato para timestamp de llegada al lavadero aliado (HU16)
  const formatearHoraIngreso = (fechaIso?: string | null) => {
    if (!fechaIso) return '';
    try {
      const d = new Date(fechaIso);
      return isNaN(d.getTime())
        ? ''
        : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    } catch {
      return '';
    }
  };

  const estadosIngresoLavadero = [
    'en_lavadero',
    'lavado_en_proceso',
    'lavado_terminado',
    'en_camino_regreso',
    'vehiculo_entregado',
    'servicio_finalizado',
  ];
  const mostrarIngresoLavadero = estadosIngresoLavadero.includes(servicio.estado);
  const horaIngresoTexto =
    formatearHoraIngreso(horaIngresoLavadero) ||
    formatearHoraIngreso(evidencias[0]?.creadoAt) ||
    formatearHoraIngreso(servicio.created_at) ||
    'Confirmado';

  return (
    <FondoLavado
      titulo="Detalle del servicio"
      subtitulo={`Servicio #${servicio.id.slice(0, 8).toUpperCase()}`}
      encabezadoFijo
      sinTarjeta
      onVolver={onVolver}
    >
      {/* Banner de Estado Actual */}
      <View style={[styles.bannerEstado, { backgroundColor: estadoInfo.fondo }]}>
        <MaterialCommunityIcons name={estadoInfo.icono} size={22} color={estadoInfo.color} />
        <View style={styles.columnaEstado}>
          <Text style={[styles.tituloEstado, { color: estadoInfo.color }]}>
            {estadoInfo.texto}
          </Text>
          <Text style={styles.subtextoEstado}>
            {simulandoGps
              ? `Simulando avance GPS (${progresoGps}%) · Transmitiendo a la BD`
              : gpsActivo
                ? 'GPS en vivo activo · Transmitiendo posición'
                : 'Seguimiento de telemetría y GPS en tiempo real'}
          </Text>
        </View>
      </View>

      {/* Botón de simulación GPS para pruebas en Expo Go */}
      {ESTADOS_EN_MOVIMIENTO.includes(servicio.estado) && (
        <View style={styles.contenedorSimuladorGps}>
          <TouchableOpacity
            style={[styles.botonSimuladorGps, simulandoGps && styles.botonSimuladorGpsActivo]}
            onPress={simulandoGps ? detenerSimulacionGps : iniciarSimulacionGps}
            activeOpacity={0.8}
          >
            <MaterialCommunityIcons
              name={simulandoGps ? 'stop-circle' : 'navigation-variant'}
              size={18}
              color={simulandoGps ? '#DC2626' : '#0284C7'}
            />
            <Text style={[styles.textoSimuladorGps, simulandoGps && styles.textoSimuladorGpsActivo]}>
              {simulandoGps
                ? `Transmitiendo recorrido GPS (${progresoGps}%) · Detener`
                : '🚗 Simular avance GPS en vivo (Modo Prueba)'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Tarjeta de Ganancia y Valores */}
      <View style={styles.tarjetaSeccion}>
        <View style={styles.filaGananciaPrincipal}>
          <View>
            <Text style={styles.etiquetaGanancia}>Tu ganancia estimada</Text>
            <Text style={styles.montoGanancia}>{formatearDinero(gananciaMonto)}</Text>
          </View>
        </View>

        <View style={styles.divisor} />

        <View style={styles.filaDetalleValor}>
          <Text style={styles.etiquetaDetalleValor}>Tarifa total del servicio:</Text>
          <Text style={styles.valorDetalleValor}>{formatearDinero(precioTotal)}</Text>
        </View>
      </View>

      {/* Vehículo y Tipo de Lavado */}
      <View style={styles.tarjetaSeccion}>
        <Text style={styles.tituloSeccion}>Vehículo y Servicio</Text>

        <View style={styles.filaVehiculo}>
          <View style={styles.placaBadge}>
            <Text style={styles.placaPais}>COLOMBIA</Text>
            <Text style={styles.placaTexto}>{vehiculo.placa}</Text>
          </View>

          <View style={styles.infoVehiculo}>
            <Text style={styles.modeloTexto}>{vehiculo.marca} {vehiculo.linea}</Text>
            <View style={styles.badgeTipoLavado}>
              <MaterialCommunityIcons name="water" size={13} color="#0284C7" />
              <Text style={styles.textoTipoLavado}>{tipoLavado}</Text>
            </View>
          </View>
        </View>
      </View>

      {/* Cliente y Chat */}
      <View style={styles.tarjetaSeccion}>
        <Text style={styles.tituloSeccion}>Cliente</Text>
        <View style={styles.filaCliente}>
          <View style={styles.avatarCliente}>
            <MaterialCommunityIcons name="account" size={20} color={colores.azul} />
          </View>
          <View>
            <Text style={styles.nombreCliente}>{clienteNombre}</Text>
            <Text style={styles.rolCliente}>Cliente verificado LavaCarTi</Text>
          </View>
        </View>

        <BotonAccesoChat
          servicioId={servicio.id}
          estadoServicio={servicio.estado}
          rolDestino="cliente"
        />
      </View>

      {/* Itinerario Completo de Ruta */}
      <View style={styles.tarjetaSeccion}>
        <Text style={styles.tituloSeccion}>Itinerario del Viaje</Text>

        {/* Punto 1: Recogida */}
        <View style={styles.itemPuntoRuta}>
          <View style={styles.circuloPuntoRecogida}>
            <MaterialCommunityIcons name="map-marker" size={16} color="#0284C7" />
          </View>
          <View style={styles.datosPuntoRuta}>
            <View style={styles.filaSubtituloPunto}>
              <Text style={styles.etiquetaPuntoRecogida}>1. Punto de recogida</Text>
              {fechaRecogida ? (
                <Text style={styles.horaPunto}>{fechaRecogida}</Text>
              ) : null}
            </View>
            <Text style={styles.direccionPunto}>{servicio.direccion_recogida}</Text>
          </View>
        </View>

        {/* Conector */}
        <View style={styles.lineaVerticalConector} />

        {/* Punto 2: Lavadero Aliado */}
        <View style={styles.itemPuntoRuta}>
          <View style={styles.circuloPuntoLavadero}>
            <MaterialCommunityIcons name="storefront-outline" size={16} color="#0D9488" />
          </View>
          <View style={styles.datosPuntoRuta}>
            <Text style={styles.etiquetaPuntoLavadero}>2. Lavadero aliado de destino</Text>
            <Text style={styles.nombreLavaderoRuta}>{lavadero.nombre}</Text>
            <Text style={styles.direccionPunto}>{lavadero.direccion}</Text>
            {mostrarIngresoLavadero ? (
              <View style={styles.badgeIngresoConfirmado}>
                <MaterialCommunityIcons name="check-circle" size={13} color="#059669" />
                <Text style={styles.textoBadgeIngreso}>
                  ✓ Ingreso confirmado: {horaIngresoTexto}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Conector */}
        <View style={styles.lineaVerticalConector} />

        {/* Punto 3: Entrega */}
        <View style={styles.itemPuntoRuta}>
          <View style={styles.circuloPuntoEntrega}>
            <MaterialCommunityIcons name="flag-checkered" size={16} color="#059669" />
          </View>
          <View style={styles.datosPuntoRuta}>
            <Text style={styles.etiquetaPuntoEntrega}>3. Punto de entrega final</Text>
            <Text style={styles.direccionPunto}>
              {servicio.direccion_entrega || servicio.direccion_recogida}
            </Text>
          </View>
        </View>
      </View>

      {/* Indicaciones de Acceso (si las hay) */}
      {servicio.indicaciones_acceso ? (
        <View style={styles.tarjetaSeccion}>
          <View style={styles.filaIndicacionesTitulo}>
            <MaterialCommunityIcons name="information-outline" size={18} color="#D97706" />
            <Text style={styles.tituloSeccion}>Indicaciones de acceso</Text>
          </View>
          <Text style={styles.textoIndicaciones}>{servicio.indicaciones_acceso}</Text>
        </View>
      ) : null}
      {/* HUM4: Notas o Recomendaciones Especiales del Cliente */}
      <View style={styles.tarjetaSeccion}>
        <View style={styles.filaNotasTitulo}>
          <MaterialCommunityIcons
            name="clipboard-text-outline"
            size={18}
            color={servicio.notas ? '#7C3AED' : colores.textoSuave}
          />
          <Text style={styles.tituloSeccion}>Recomendaciones del cliente</Text>
        </View>
        {servicio.notas ? (
          <View style={styles.cajaNotasDestacada}>
            <Text style={styles.textoNotasCliente}>{servicio.notas}</Text>
          </View>
        ) : (
          <Text style={styles.textoSinNotas}>Sin instrucciones especiales</Text>
        )}
      </View>

      {/* ========================================================================= */}
      {/* SECCIÓN OPERATIVA HU16: LLEGADA AL LAVADERO, INICIO Y EVIDENCIA CONTINUA */}
      {/* ========================================================================= */}

      {/* 1. Estado en_camino_lavadero: Botón para registrar llegada */}
      {servicio.estado === 'en_camino_lavadero' && (
        <View style={styles.tarjetaOperativa}>
          <View style={styles.encabezadoOperativo}>
            <MaterialCommunityIcons name="store-marker-outline" size={20} color="#059669" />
            <Text style={styles.tituloOperativo}>Llegada al Lavadero Aliado</Text>
          </View>
          <Text style={styles.descripcionOperativa}>
            Confirma tu llegada a {lavadero.nombre} para habilitar la toma de fotografías e iniciar el lavado.
          </Text>
          <TouchableOpacity
            style={styles.botonAccionPrimarioVerde}
            onPress={handleRegistrarLlegadaLavadero}
            disabled={ejecutandoAccion}
            activeOpacity={0.85}
          >
            {ejecutandoAccion ? (
              <ActivityIndicator color={colores.blanco} size="small" />
            ) : (
              <View style={styles.filaBotonAccion}>
                <MaterialCommunityIcons name="check-circle-outline" size={18} color={colores.blanco} />
                <Text style={styles.textoBotonPrimario}>Registrar llegada al lavadero</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* 2. Estado en_lavadero: Tomar foto e iniciar lavado */}
      {servicio.estado === 'en_lavadero' && (
        <View style={styles.tarjetaOperativa}>
          <View style={styles.encabezadoOperativo}>
            <MaterialCommunityIcons name="camera-plus-outline" size={20} color="#D97706" />
            <Text style={styles.tituloOperativo}>Evidencia Inicial del Lavado</Text>
          </View>
          <Text style={styles.descripcionOperativa}>
            Toma al menos una fotografía del vehículo en la bahía de lavado para iniciar el servicio.
          </Text>
          <View style={styles.filaBotonesMedios}>
            <TouchableOpacity
              style={styles.botonMedio}
              onPress={handleAbrirCamaraIniciarLavado}
              activeOpacity={0.85}
            >
              <MaterialCommunityIcons name="camera" size={18} color="#0284C7" />
              <Text style={styles.textoBotonMedio}>Tomar Foto</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.botonMedio}
              onPress={handleAbrirGaleriaIniciarLavado}
              activeOpacity={0.85}
            >
              <MaterialCommunityIcons name="image-outline" size={18} color="#0284C7" />
              <Text style={styles.textoBotonMedio}>Elegir Galería</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* 3. Estado lavado_en_proceso: Evidencias continuas (Max 8 fotos, Meta 2 videos) y Finalizar */}
      {servicio.estado === 'lavado_en_proceso' && (
        <View style={styles.tarjetaOperativa}>
          <View style={styles.filaTituloConContadores}>
            <View style={styles.encabezadoOperativo}>
              <MaterialCommunityIcons name="water-pump" size={20} color="#2563EB" />
              <Text style={styles.tituloOperativo}>Evidencias del Lavado</Text>
            </View>

            {/* Contadores en tiempo real */}
            <View style={styles.filaContadores}>
              <View style={[styles.badgeContador, totalFotos >= MAX_FOTOS && styles.badgeContadorLleno]}>
                <MaterialCommunityIcons name="camera" size={12} color={totalFotos >= MAX_FOTOS ? '#DC2626' : '#0284C7'} />
                <Text style={[styles.textoContador, totalFotos >= MAX_FOTOS && styles.textoContadorLleno]}>
                  Fotos: {totalFotos}/{MAX_FOTOS}
                </Text>
              </View>

              <View style={[styles.badgeContador, totalVideos >= META_VIDEOS && styles.badgeContadorMetaCumplida]}>
                <MaterialCommunityIcons name="video" size={12} color={totalVideos >= META_VIDEOS ? '#059669' : '#D97706'} />
                <Text style={[styles.textoContador, totalVideos >= META_VIDEOS && styles.textoContadorMetaCumplida]}>
                  Videos: {totalVideos}/{META_VIDEOS}
                </Text>
              </View>
            </View>
          </View>

          <Text style={styles.descripcionOperativa}>
            Registra el progreso del lavado (jabón, enjuague, secado, aspirado). Límite de 8 fotos y meta de 2 videos.
          </Text>

          {/* Botonera de captura continua */}
          <View style={styles.cuadriculaBotonesCaptura}>
            <TouchableOpacity
              style={[styles.botonCapturaCuadricula, totalFotos >= MAX_FOTOS && styles.botonDeshabilitado]}
              onPress={handleTomarFotoAdicional}
              disabled={totalFotos >= MAX_FOTOS}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="camera" size={20} color={totalFotos >= MAX_FOTOS ? '#94A3B8' : '#0284C7'} />
              <Text style={[styles.textoBotonCaptura, totalFotos >= MAX_FOTOS && styles.textoDeshabilitado]}>
                Tomar Foto
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.botonCapturaCuadricula, totalFotos >= MAX_FOTOS && styles.botonDeshabilitado]}
              onPress={handleSeleccionarFotoAdicional}
              disabled={totalFotos >= MAX_FOTOS}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="image" size={20} color={totalFotos >= MAX_FOTOS ? '#94A3B8' : '#0284C7'} />
              <Text style={[styles.textoBotonCaptura, totalFotos >= MAX_FOTOS && styles.textoDeshabilitado]}>
                Subir Foto
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.botonCapturaCuadricula}
              onPress={handleGrabarVideoAdicional}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="video" size={20} color="#7C3AED" />
              <Text style={styles.textoBotonCaptura}>Grabar Video</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.botonCapturaCuadricula}
              onPress={handleSeleccionarVideoAdicional}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="video-plus" size={20} color="#7C3AED" />
              <Text style={styles.textoBotonCaptura}>Subir Video</Text>
            </TouchableOpacity>
          </View>

          {errorEvidencias ? (
            <View style={styles.contenedorErrorEvidencias}>
              <Text style={styles.textoErrorEvidencias}>{errorEvidencias}</Text>
              <TouchableOpacity
                style={styles.botonReintentarEvidencias}
                onPress={cargarEvidencias}
                accessibilityRole="button"
                accessibilityLabel="Reintentar cargar evidencias"
              >
                <MaterialCommunityIcons name="refresh" size={16} color={colores.blanco} />
                <Text style={styles.textoBotonReintentarEvidencias}>Reintentar</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Mini-galería de evidencias ya registradas */}
          {cargandoEvidencias ? (
            <ActivityIndicator size="small" color="#0284C7" style={styles.espaciadorCentro} />
          ) : evidencias.length > 0 ? (
            <View style={styles.contenedorMiniGaleria}>
              <Text style={styles.subtituloGaleria}>Evidencias registradas ({evidencias.length}):</Text>
              <View style={styles.filaMiniGaleria}>
                {evidencias.map((item, index) => (
                  <TouchableOpacity
                    key={item.id}
                    style={styles.tarjetaMiniaturaEvidencia}
                    onPress={() => handleAbrirVisorEvidencias(index)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`Ver evidencia ${index + 1}`}
                  >
                    {item.tipo === 'video' ? (
                      <View style={styles.miniaturaVideo}>
                        <MaterialCommunityIcons name="play-circle" size={26} color="#7C3AED" />
                        <Text style={styles.textoMiniaturaVideo}>Video</Text>
                      </View>
                    ) : (
                      <Image
                        source={{ uri: item.urlFirmada }}
                        style={styles.imagenMiniatura}
                        contentFit="cover"
                        transition={150}
                      />
                    )}
                    <Text style={styles.notaMiniatura} numberOfLines={1}>
                      {item.nota || (item.tipo === 'video' ? 'Video' : 'Foto')}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}

          {/* Botón principal e independiente: Finalizar Lavado */}
          <View style={styles.separadorAccionFinalizar} />
          <TouchableOpacity
            style={styles.botonFinalizarLavado}
            onPress={handlePulsarFinalizarLavado}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Finalizar Lavado"
          >
            <View style={styles.filaBotonAccion}>
              <MaterialCommunityIcons name="check-decagram" size={20} color={colores.blanco} />
              <Text style={styles.textoBotonFinalizarLavado}>Finalizar Lavado (Foto Entrega)</Text>
            </View>
          </TouchableOpacity>
        </View>
      )}

      {/* 4. Estado lavado_terminado en adelante: Historial completo de evidencias registradas */}
      {(servicio.estado === 'lavado_terminado' ||
        servicio.estado === 'en_camino_regreso' ||
        servicio.estado === 'vehiculo_entregado' ||
        servicio.estado === 'servicio_finalizado') &&
        evidencias.length > 0 && (
          <View style={styles.tarjetaSeccion}>
            <View style={styles.encabezadoOperativo}>
              <MaterialCommunityIcons name="check-all" size={20} color="#059669" />
              <Text style={styles.tituloSeccion}>Evidencias del Lavado Realizado ({evidencias.length})</Text>
            </View>
            <View style={styles.filaMiniGaleria}>
              {evidencias.map((item, index) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.tarjetaMiniaturaEvidencia}
                  onPress={() => handleAbrirVisorEvidencias(index)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Ver evidencia ${index + 1}`}
                >
                  {item.tipo === 'video' ? (
                    <View style={styles.miniaturaVideo}>
                      <MaterialCommunityIcons name="play-circle" size={26} color="#7C3AED" />
                      <Text style={styles.textoMiniaturaVideo}>Video</Text>
                    </View>
                  ) : (
                    <Image
                      source={{ uri: item.urlFirmada }}
                      style={styles.imagenMiniatura}
                      contentFit="cover"
                      transition={150}
                    />
                  )}
                  <Text style={styles.notaMiniatura} numberOfLines={1}>
                    {item.nota || (item.tipo === 'video' ? 'Video' : 'Foto')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Botón secundario permanente para consultar el historial en el visor */}
            {evidencias.length > 0 ? (
              <TouchableOpacity
                style={styles.botonVerEvidenciasSecundario}
                onPress={() => handleAbrirVisorEvidencias(0)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Ver evidencias cargadas"
              >
                <MaterialCommunityIcons name="image-multiple-outline" size={18} color="#0284C7" />
                <Text style={styles.textoBotonVerEvidencias}>Ver evidencias cargadas</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}

      {/* HU22: Resumen de finalización exitosa y acreditación de saldo */}
      {servicio.estado === 'servicio_finalizado' ? (
        <View style={[styles.tarjetaOperativa, { borderColor: '#A7F3D0', backgroundColor: '#F0FDF4' }]}>
          <View style={styles.encabezadoOperativo}>
            <MaterialCommunityIcons name="check-decagram" size={22} color="#059669" />
            <Text style={[styles.tituloOperativo, { color: '#065F46' }]}>Servicio Finalizado con Éxito</Text>
          </View>
          <Text style={[styles.descripcionOperativa, { color: '#047857' }]}>
            El vehículo fue entregado conforme al cliente. El abono ha sido acreditado automáticamente a tu saldo acumulado sin retirar.
          </Text>
          {servicio.precio ? (
            <View style={{ marginTop: 8, padding: 10, backgroundColor: '#FFFFFF', borderRadius: 8, borderWidth: 1, borderColor: '#D1FAE5', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontSize: 13, color: '#374151', fontWeight: '500' }}>Ganancia acreditada ({porcentajeConductor}%):</Text>
              <Text style={{ fontSize: 15, fontWeight: '800', color: '#059669' }}>
                {formatearDinero(gananciaMonto)}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.espacioFinal} />

      {/* Botón de acción operativa de useTransicionServicio (para otros estados como ruta de regreso).
          Se omite en en_camino_lavadero ya que cuenta con la tarjeta dedicada "Llegada al Lavadero Aliado". */}
      {accionSiguiente && servicio.estado !== 'en_camino_lavadero' ? (
        <TouchableOpacity
          style={[styles.botonAccionTransicion, { backgroundColor: accionSiguiente.colorFondo }]}
          onPress={() => {
            if (entregaBloqueada) return;
            avanzarEstado();
          }}
          disabled={cargando || entregaBloqueada}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={accionSiguiente.textoBoton}
          accessibilityState={{ disabled: cargando || entregaBloqueada }}
        >
          {cargando ? (
            <ActivityIndicator color={colores.blanco} size="small" />
          ) : (
            <View style={styles.filaBotonAccion}>
              <MaterialCommunityIcons name={accionSiguiente.icono} size={20} color={colores.blanco} />
              <Text style={styles.textoBotonAccionTransicion}>{accionSiguiente.textoBoton}</Text>
            </View>
          )}
        </TouchableOpacity>
      ) : null}

      {entrega && !entrega.habilitado ? (
        <View style={styles.bloqueEntrega}>
          <Text style={styles.textoBloqueEntrega}>{entrega.motivo}</Text>
          {entrega.accion === 'reintentar' ? (
            <TouchableOpacity
              style={styles.botonBloqueEntrega}
              onPress={() => {
                avanceFinal.reintentar();
                reporteComparativo.reintentar();
              }}
              accessibilityRole="button"
              accessibilityLabel="Reintentar"
            >
              <Text style={styles.textoBotonBloqueEntrega}>Reintentar</Text>
            </TouchableOpacity>
          ) : null}
          {entrega.accion === 'abrir_reporte' ? (
            <TouchableOpacity
              style={styles.botonBloqueEntrega}
              onPress={() => router.push(`/reporte-comparativo/${encodeURIComponent(servicio.id)}` as Href)}
              accessibilityRole="button"
              accessibilityLabel="Ir al reporte comparativo"
            >
              <Text style={styles.textoBotonBloqueEntrega}>Ir al reporte comparativo</Text>
            </TouchableOpacity>
          ) : null}
          {entrega.accion === 'abrir_final' && destinoFinal ? (
            <TouchableOpacity
              style={styles.botonBloqueEntrega}
              onPress={() => router.push(destinoFinal as unknown as Href)}
              accessibilityRole="button"
              accessibilityLabel="Ir a la inspección final"
            >
              <Text style={styles.textoBotonBloqueEntrega}>Ir a la inspección final</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {/* Botón inferior volver */}
      <TouchableOpacity style={styles.botonVolverLista} onPress={onVolver} activeOpacity={0.85}>
        <Text style={styles.textoBotonVolverLista}>Volver a mis servicios</Text>
      </TouchableOpacity>

      {/* Modal Preview para verificar y confirmar la subida de evidencia */}
      <ModalPreviewEvidencia
        visible={modalPreviewVisible}
        fotoUri={fotoCapturadaUri}
        subiendo={subiendoEvidencia}
        placaVehiculo={vehiculo.placa}
        tipo={tipoEvidenciaPendiente}
        onRepetir={async () => {
          if (tipoEvidenciaPendiente === 'video') {
            await handleGrabarVideoAdicional();
          } else {
            const uri = await capturarFotoEvidencia();
            if (uri) setFotoCapturadaUri(uri);
          }
        }}
        onConfirmar={handleConfirmarSubidaMedio}
        onCerrar={() => {
          setModalPreviewVisible(false);
          setFotoCapturadaUri(null);
          setAccionEvidenciaPendiente(null);
        }}
      />

      {/* Visor interactivo a pantalla completa de evidencias cargadas */}
      <ModalVisorEvidencias
        visible={modalVisorVisible}
        evidencias={evidencias}
        indiceInicial={indiceVisorEvidencias}
        onCerrar={() => setModalVisorVisible(false)}
      />
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  bannerEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    marginBottom: 14,
  },
  columnaEstado: {
    flex: 1,
  },
  tituloEstado: {
    fontSize: 14,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  subtextoEstado: {
    fontSize: 11.5,
    color: colores.textoSuave,
    marginTop: 2,
  },
  tarjetaSeccion: {
    backgroundColor: colores.blanco,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  tarjetaOperativa: {
    backgroundColor: colores.blanco,
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1.5,
    borderColor: '#BAE6FD',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  encabezadoOperativo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tituloOperativo: {
    fontSize: 14,
    fontWeight: '800',
    color: colores.texto,
  },
  descripcionOperativa: {
    fontSize: 12.5,
    color: colores.textoSuave,
    lineHeight: 18,
    marginTop: 6,
    marginBottom: 14,
  },
  filaTituloConContadores: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  filaContadores: {
    flexDirection: 'row',
    gap: 8,
  },
  badgeContador: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  badgeContadorLleno: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FECACA',
  },
  badgeContadorMetaCumplida: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  textoContador: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
  },
  textoContadorLleno: {
    color: '#DC2626',
  },
  textoContadorMetaCumplida: {
    color: '#059669',
  },
  cuadriculaBotonesCaptura: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  botonCapturaCuadricula: {
    flexBasis: '48%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingVertical: 10,
  },
  textoBotonCaptura: {
    fontSize: 12.5,
    fontWeight: '700',
    color: colores.texto,
  },
  botonDeshabilitado: {
    opacity: 0.45,
    backgroundColor: '#F1F5F9',
  },
  textoDeshabilitado: {
    color: '#94A3B8',
  },
  contenedorMiniGaleria: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  subtituloGaleria: {
    fontSize: 12,
    fontWeight: '700',
    color: colores.textoSuave,
    marginBottom: 8,
  },
  filaMiniGaleria: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tarjetaMiniaturaEvidencia: {
    width: 74,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  imagenMiniatura: {
    width: '100%',
    height: 56,
  },
  miniaturaVideo: {
    width: '100%',
    height: 56,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoMiniaturaVideo: {
    fontSize: 9,
    fontWeight: '700',
    color: '#7C3AED',
    marginTop: 2,
  },
  notaMiniatura: {
    fontSize: 9,
    color: colores.textoSuave,
    paddingHorizontal: 4,
    paddingVertical: 3,
    textAlign: 'center',
  },
  separadorAccionFinalizar: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 14,
  },
  botonFinalizarLavado: {
    backgroundColor: '#059669',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  textoBotonFinalizarLavado: {
    fontSize: 15,
    fontWeight: '800',
    color: colores.blanco,
    letterSpacing: -0.2,
  },
  filaBotonesMedios: {
    flexDirection: 'row',
    gap: 10,
  },
  botonMedio: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 10,
    paddingVertical: 11,
  },
  textoBotonMedio: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0284C7',
  },
  botonAccionPrimarioVerde: {
    backgroundColor: '#059669',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoBotonPrimario: {
    fontSize: 14,
    fontWeight: '700',
    color: colores.blanco,
  },
  filaGananciaPrincipal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  etiquetaGanancia: {
    fontSize: 12,
    color: colores.textoSuave,
    fontWeight: '600',
  },
  montoGanancia: {
    fontSize: 26,
    fontWeight: '900',
    color: '#059669',
    marginTop: 2,
  },
  badgeComision: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  textoBadgeComision: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#047857',
  },
  divisor: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 12,
  },
  filaDetalleValor: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  etiquetaDetalleValor: {
    fontSize: 13,
    color: colores.textoSuave,
  },
  valorDetalleValor: {
    fontSize: 14,
    fontWeight: '700',
    color: colores.texto,
  },
  tituloSeccion: {
    fontSize: 13,
    fontWeight: '800',
    color: colores.texto,
    marginBottom: 12,
    letterSpacing: -0.2,
  },
  filaVehiculo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  placaBadge: {
    backgroundColor: '#FEF08A',
    borderWidth: 1.5,
    borderColor: '#CA8A04',
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 84,
  },
  placaPais: {
    fontSize: 7.5,
    fontWeight: '800',
    color: '#854D0E',
    letterSpacing: 0.8,
  },
  placaTexto: {
    fontSize: 14.5,
    fontWeight: '900',
    color: '#1C1917',
    letterSpacing: 1.2,
  },
  infoVehiculo: {
    flex: 1,
    gap: 4,
  },
  modeloTexto: {
    fontSize: 15,
    fontWeight: '700',
    color: colores.texto,
  },
  badgeTipoLavado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E0F2FE',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 8,
  },
  textoTipoLavado: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0369A1',
  },
  filaCliente: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  avatarCliente: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nombreCliente: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colores.texto,
  },
  rolCliente: {
    fontSize: 12,
    color: colores.textoSuave,
    marginTop: 1,
  },
  itemPuntoRuta: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  circuloPuntoRecogida: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  circuloPuntoLavadero: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  circuloPuntoEntrega: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  datosPuntoRuta: {
    flex: 1,
  },
  filaSubtituloPunto: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  etiquetaPuntoRecogida: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0284C7',
  },
  horaPunto: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colores.textoSuave,
  },
  etiquetaPuntoLavadero: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0D9488',
  },
  nombreLavaderoRuta: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colores.texto,
    marginTop: 2,
  },
  badgeIngresoConfirmado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  textoBadgeIngreso: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#065F46',
  },
  etiquetaPuntoEntrega: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#059669',
  },
  direccionPunto: {
    fontSize: 13,
    color: colores.texto,
    marginTop: 2,
    lineHeight: 18,
    fontWeight: '500',
  },
  lineaVerticalConector: {
    width: 2,
    height: 20,
    backgroundColor: '#CBD5E1',
    marginLeft: 14,
    marginVertical: 4,
  },
  filaIndicacionesTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  textoIndicaciones: {
    fontSize: 13,
    color: colores.textoSuave,
    lineHeight: 18,
  },
  filaNotasTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  cajaNotasDestacada: {
    backgroundColor: '#F5F3FF',
    borderLeftWidth: 3,
    borderLeftColor: '#7C3AED',
    padding: 10,
    borderRadius: 8,
  },
  textoNotasCliente: {
    fontSize: 13,
    color: '#4C1D95',
    lineHeight: 18,
    fontWeight: '500',
  },
  textoSinNotas: {
    fontSize: 13,
    color: colores.textoSuave,
    fontStyle: 'italic',
  },
  espacioFinal: {
    height: 12,
  },
  espaciadorCentro: {
    marginVertical: 12,
  },
  botonVolverLista: {
    backgroundColor: '#F1F5F9',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  textoBotonVolverLista: {
    fontSize: 14,
    fontWeight: '700',
    color: colores.textoSuave,
  },
  botonAccionTransicion: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  filaBotonAccion: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  bloqueEntrega: { gap: 8, marginBottom: 10 },
  textoBloqueEntrega: { ...tipografia.detalle, color: colores.textoSuave, textAlign: 'center' },
  botonBloqueEntrega: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radio.campo, borderWidth: 1.5, borderColor: colores.azul, backgroundColor: colores.blanco },
  textoBotonBloqueEntrega: { ...tipografia.etiqueta, color: colores.azul },
  textoBotonAccionTransicion: {
    fontSize: 15,
    fontWeight: '700',
    color: colores.blanco,
  },
  contenedorSimuladorGps: {
    marginBottom: 14,
  },
  botonSimuladorGps: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 8,
  },
  botonSimuladorGpsActivo: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FECACA',
  },
  textoSimuladorGps: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0284C7',
  },
  textoSimuladorGpsActivo: {
    color: '#DC2626',
  },
  botonVerEvidenciasSecundario: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#E0F2FE',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 10,
    height: 44,
    marginTop: 14,
  },
  textoBotonVerEvidencias: {
    color: '#0284C7',
    fontSize: 13.5,
    fontWeight: '700',
  },
  contenedorErrorEvidencias: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    padding: 12,
    marginVertical: 10,
    alignItems: 'center',
    gap: 8,
  },
  textoErrorEvidencias: {
    color: '#DC2626',
    fontSize: 13,
    textAlign: 'center',
  },
  botonReintentarEvidencias: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    borderRadius: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  textoBotonReintentarEvidencias: {
    color: colores.blanco,
    fontSize: 12.5,
    fontWeight: '700',
  },
});
