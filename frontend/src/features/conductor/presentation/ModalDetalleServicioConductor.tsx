import React from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio } from '@/core/ui/tema';
import type { ServicioActivoConductorDetalle } from '@/features/didit/infrastructure/didit-licencia-api';
import { useTransicionServicio } from '../application/useTransicionServicio';
import { BotonAccesoChat } from '@/features/chat/presentation/BotonAccesoChat';

interface ModalDetalleServicioConductorProps {
  visible: boolean;
  servicio: ServicioActivoConductorDetalle | null;
  onCerrar: () => void;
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
    default:
      return { texto: estado.replace(/_/g, ' '), icono: 'car-connected', color: '#0284C7', fondo: '#E0F2FE' };
  }
}

export function ModalDetalleServicioConductor({
  visible,
  servicio,
  onCerrar,
  ubicacionActual,
  onTransicionExitosa,
}: ModalDetalleServicioConductorProps) {
  if (!servicio) return null;

  const { cargando, accionSiguiente, avanzarEstado } = useTransicionServicio(
    servicio,
    ubicacionActual,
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
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCerrar}>
      <View style={styles.overlay}>
        <View style={styles.modalContenedor}>
          {/* Barra superior de arrastre / acento */}
          <View style={styles.barraAcento} />

          {/* Encabezado del Modal */}
          <View style={styles.encabezado}>
            <View style={styles.filaTitulo}>
              <View style={styles.iconoEncabezado}>
                <MaterialCommunityIcons name="car-wash" size={22} color={colores.azul} />
              </View>
              <View>
                <Text style={styles.tituloModal}>Detalle del Servicio</Text>
                <Text style={styles.subtituloModal}>
                  #{servicio.id.slice(0, 8).toUpperCase()}
                </Text>
              </View>
            </View>

            <TouchableOpacity style={styles.botonCerrar} onPress={onCerrar} activeOpacity={0.7}>
              <MaterialCommunityIcons name="close" size={20} color={colores.textoSuave} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
            {/* Banner de Estado Actual */}
            <View style={[styles.bannerEstado, { backgroundColor: estadoInfo.fondo }]}>
              <MaterialCommunityIcons name={estadoInfo.icono} size={20} color={estadoInfo.color} />
              <View style={styles.columnaEstado}>
                <Text style={[styles.tituloEstado, { color: estadoInfo.color }]}>
                  {estadoInfo.texto}
                </Text>
                <Text style={styles.subtextoEstado}>
                  Seguimiento de telemetría y GPS en tiempo real
                </Text>
              </View>
            </View>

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

            {/* Cliente */}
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
          </ScrollView>

          {/* Botones inferiores de acción */}
          <View style={styles.pieModal}>
            {accionSiguiente ? (
              <TouchableOpacity
                style={[styles.botonAccionTransicion, { backgroundColor: accionSiguiente.colorFondo }]}
                onPress={avanzarEstado}
                disabled={cargando}
                activeOpacity={0.85}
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

            <TouchableOpacity style={styles.botonEntendido} onPress={onCerrar} activeOpacity={0.85}>
              <Text style={styles.textoBotonEntendido}>Cerrar detalle</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  modalContenedor: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 10,
  },
  barraAcento: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 8,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  filaTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconoEncabezado: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tituloModal: {
    fontSize: 17,
    fontWeight: '800',
    color: colores.texto,
  },
  subtituloModal: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0284C7',
    marginTop: 1,
  },
  botonCerrar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  bannerEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    marginBottom: 16,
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
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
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
  },
  avatarCliente: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colores.espuma,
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
    color: '#92400E',
    lineHeight: 19,
    backgroundColor: '#FEF3C7',
    padding: 10,
    borderRadius: 8,
  },
  espacioFinal: {
    height: 20,
  },
  pieModal: {
    padding: 16,
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: colores.blanco,
  },
  botonAccionTransicion: {
    borderRadius: radio.boton,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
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
  botonEntendido: {
    backgroundColor: '#F1F5F9',
    borderRadius: radio.boton,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoBotonEntendido: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
});

