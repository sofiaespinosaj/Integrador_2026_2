import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores } from '@/core/ui/tema';
import { FondoLavado } from '@/core/ui/FondoLavado';
import type { ServicioActivoConductorDetalle } from '@/features/didit/infrastructure/didit-licencia-api';
import { registrarUbicacionConductor } from '@/features/didit/infrastructure/didit-licencia-api';
import { BotonAccesoChat } from '@/features/chat/presentation/BotonAccesoChat';
import { useTransicionServicio } from '../application/useTransicionServicio';
import { useGeolocalizacionConductor } from '../application/useGeolocalizacionConductor';
import { consultarRutaMapbox } from '@/features/servicios/infrastructure/mapbox-directions';

interface PantallaDetalleServicioConductorProps {
  servicio: ServicioActivoConductorDetalle;
  onVolver: () => void;
  ubicacionActual?: { latitud: number; longitud: number } | null;
  onTransicionExitosa?: () => void;
}

const COMISION_CONDUCTOR = 0.15; // 15%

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
    case 'lavado_en_proceso':
      return { texto: 'En proceso de lavado', icono: 'water', color: '#2563EB', fondo: '#DBEAFE' };
    case 'lavado_terminado':
      return { texto: 'Lavado completado', icono: 'check-decagram', color: '#059669', fondo: '#D1FAE5' };
    case 'en_camino_regreso':
      return { texto: 'En camino de regreso al cliente', icono: 'car-back', color: '#059669', fondo: '#D1FAE5' };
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

  // Activar GPS automáticamente al entrar a la pantalla si el servicio está en ruta
  React.useEffect(() => {
    if (ESTADOS_EN_MOVIMIENTO.includes(servicio.estado)) {
      void activarGps();
    }
    return () => {
      detenerGps();
    };
  }, [servicio.estado, activarGps, detenerGps]);

  // Simulación de avance GPS para pruebas sin desplazamiento físico (Expo Go)
  const [simulandoGps, setSimulandoGps] = React.useState(false);
  const [progresoGps, setProgresoGps] = React.useState(0);
  const simGpsTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  // Transmisión continua de telemetría GPS del conductor al backend cada 4 segundos
  const ultimaTransmisionRef = React.useRef<number>(0);
  React.useEffect(() => {
    // Si la simulación está activa, la simulación misma se encarga de transmitir los puntos de la ruta
    if (!ubicacion || !ESTADOS_EN_MOVIMIENTO.includes(servicio.estado) || simulandoGps) return;

    const ahora = Date.now();
    if (ahora - ultimaTransmisionRef.current >= 4000 || ultimaTransmisionRef.current === 0) {
      ultimaTransmisionRef.current = ahora;
      void registrarUbicacionConductor({
        latitud: ubicacion.latitud,
        longitud: ubicacion.longitud,
        servicio_id: servicio.id,
      }).catch(() => {});
    }
  }, [ubicacion, servicio.estado, servicio.id, simulandoGps]);

  const detenerSimulacionGps = React.useCallback(() => {
    if (simGpsTimerRef.current) {
      clearInterval(simGpsTimerRef.current);
      simGpsTimerRef.current = null;
    }
    setSimulandoGps(false);
  }, [setSimulandoGps]);

  const iniciarSimulacionGps = React.useCallback(async () => {
    let origLat = ubicacion?.latitud ?? (ubicacionActual?.latitud || 5.0689);
    let origLng = ubicacion?.longitud ?? (ubicacionActual?.longitud || -75.5173);
    let destLat = Number(servicio.latitud_recogida);
    let destLng = Number(servicio.longitud_recogida);

    const lav = Array.isArray(servicio.lavaderos) ? servicio.lavaderos[0] : servicio.lavaderos;
    const lavLat = (lav as any)?.latitud ? Number((lav as any).latitud) : 5.056;
    const lavLng = (lav as any)?.longitud ? Number((lav as any).longitud) : -75.489;

    if (servicio.estado === 'en_camino_recogida' || servicio.estado === 'conductor_asignado') {
      // Origen: Posición actual del conductor -> Destino: Punto de recogida
      destLat = Number(servicio.latitud_recogida);
      destLng = Number(servicio.longitud_recogida);
    } else if (servicio.estado === 'en_camino_lavadero') {
      // Origen: Punto de recogida (donde se recibió el vehículo) -> Destino: Lavadero Aliado
      origLat = Number(servicio.latitud_recogida);
      origLng = Number(servicio.longitud_recogida);
      destLat = lavLat;
      destLng = lavLng;
    } else if (servicio.estado === 'en_camino_regreso') {
      // Origen: Lavadero Aliado (de donde sale el vehículo limpio) -> Destino: Domicilio del cliente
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

    // Emitir inmediatamente el punto inicial para posicionar el vehículo sin demoras
    const coord0 = coords[0];
    void registrarUbicacionConductor({
      latitud: coord0[1],
      longitud: coord0[0],
      servicio_id: servicio.id,
    }).catch(() => {});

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
      }).catch(() => {});

      if (idx >= coords.length - 1) {
        if (simGpsTimerRef.current) clearInterval(simGpsTimerRef.current);
        simGpsTimerRef.current = null;
        setSimulandoGps(false);
        Alert.alert('¡Destino alcanzado!', 'La simulación GPS ha llegado al destino.');
      }
    }, 2500);
  }, [servicio, ubicacion, ubicacionActual, setSimulandoGps, setProgresoGps]);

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

  const vehiculo = obtenerVehiculo(servicio);
  const clienteNombre = obtenerClienteNombre(servicio);
  const tipoLavado = obtenerTipoLavadoNombre(servicio);
  const lavadero = obtenerLavadero(servicio);
  const estadoInfo = formatearEstado(servicio.estado);

  const precioTotal = servicio.precio ? Number(servicio.precio) : 50000;
  const gananciaMonto = Math.round(precioTotal * COMISION_CONDUCTOR);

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
            <View style={styles.badgeComision}>
              <Text style={styles.textoBadgeComision}>15% tarifa</Text>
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

        <View style={styles.espacioFinal} />

        {/* Botón de acción operativa / transición de estado (HU12) */}
        {accionSiguiente ? (
          <TouchableOpacity
            style={[styles.botonAccionTransicion, { backgroundColor: accionSiguiente.colorFondo }]}
            onPress={avanzarEstado}
            disabled={cargando}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={accionSiguiente.textoBoton}
          >
            {cargando ? (
              <ActivityIndicator color={colores.blanco} size="small" />
            ) : (
              <View style={styles.filaBotonAccion}>
                <MaterialCommunityIcons name={accionSiguiente.icono as any} size={20} color={colores.blanco} />
                <Text style={styles.textoBotonAccionTransicion}>{accionSiguiente.textoBoton}</Text>
              </View>
            )}
          </TouchableOpacity>
        ) : null}

        {/* Botón inferior volver */}
        <TouchableOpacity style={styles.botonVolverLista} onPress={onVolver} activeOpacity={0.85}>
          <Text style={styles.textoBotonVolverLista}>Volver a mis servicios</Text>
        </TouchableOpacity>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    backgroundColor: colores.blanco,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  botonVolver: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  espacioBotonVolver: {
    width: 38,
  },
  filaTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconoEncabezado: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tituloModal: {
    fontSize: 16,
    fontWeight: '800',
    color: colores.texto,
  },
  subtituloModal: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0284C7',
    marginTop: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },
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
  espacioFinal: {
    height: 12,
  },
  piePagina: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colores.blanco,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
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
  textoBotonAccionTransicion: {
    fontSize: 15,
    fontWeight: '700',
    color: colores.blanco,
  },
  contenedorSimuladorGps: {
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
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
});
