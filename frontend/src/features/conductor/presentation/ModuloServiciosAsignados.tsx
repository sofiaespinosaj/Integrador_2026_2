import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';

import type { ServicioActivoConductorDetalle } from '@/features/didit/infrastructure/didit-licencia-api';
import type { AvanceInspeccion } from '@/features/inspeccion/domain/avance';
import type { ReporteParaTarjeta } from '@/features/reporte-inicial/domain/acciones';
import { accionesDeTarjeta, type AccionTarjeta, type AvanceFinalTarjeta } from '../domain/accionesTarjeta';
import { motivoLlevarAlLavadero } from '@/features/reporte-inicial/domain/acciones';

interface ModuloServiciosAsignadosProps {
  servicioActivo?: ServicioActivoConductorDetalle | null;
  onPressFiltros?: () => void;
  // Abre el detalle del servicio (toda la tarjeta y los botones «Ver detalle del servicio»).
  onPressServicio?: () => void;
  // HU13 · T53: abre la pantalla de la inspección (botones «Iniciar inspección…», «Continuar inspección…» y «Ver fotos»).
  onPressInspeccion?: () => void;
  // HU18: abre la pantalla de la inspección final (con el servicio en camino de regreso) y lo que la tarjeta sabe de ella.
  onPressInspeccionFinal?: () => void;
  onPressReporteComparativo?: () => void;
  avanceFinal?: AvanceFinalTarjeta | null;
  // Avance de la inspección (solo se consulta con el servicio en inspeccion_inicial); null = todavía no se sabe.
  avanceInspeccion?: AvanceInspeccion | null;
  // HU15: abre la pantalla del reporte de estado inicial (botón del reporte, con la inspección cerrada).
  onPressReporte?: () => void;
  // HU15: estado del reporte (solo con la inspección cerrada); null = todavía no se sabe y la tarjeta queda como en la HU13.
  reporteTarjeta?: ReporteParaTarjeta | null;
  // HU15 · T41: «Llevar al lavadero» (transición de la HU09; solo con el reporte aceptado).
  onPressLlevarAlLavadero?: () => void;
  llevandoAlLavadero?: boolean;
  errorLlevarAlLavadero?: string | null;
}

const COMISION_CONDUCTOR = 0.15; // 15 % comisión/ganancia del conductor sobre el valor del servicio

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
      return { texto: 'Inspección inicial', icono: 'camera-outline', color: '#D97706', fondo: '#FEF3C7' };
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
    default:
      return { texto: estado.replace(/_/g, ' '), icono: 'car-connected', color: '#0284C7', fondo: '#E0F2FE' };
  }
}

export function ModuloServiciosAsignados({
  servicioActivo,
  onPressFiltros,
  onPressServicio,
  onPressInspeccion,
  onPressInspeccionFinal,
  onPressReporteComparativo,
  avanceInspeccion,
  avanceFinal,
  onPressReporte,
  reporteTarjeta,
  onPressLlevarAlLavadero,
  llevandoAlLavadero,
  errorLlevarAlLavadero,
}: ModuloServiciosAsignadosProps) {
  const acciones = servicioActivo ? accionesDeTarjeta(servicioActivo.estado, avanceInspeccion ?? null, reporteTarjeta ?? null, avanceFinal ?? null) : null;
  const pulsar = (accion: AccionTarjeta) => {
    if (accion.destino === 'reporte') onPressReporte?.();
    else if (accion.destino === 'inspeccion') onPressInspeccion?.();
    else if (accion.destino === 'inspeccion_final') onPressInspeccionFinal?.();
    else if (accion.destino === 'reporte_comparativo') onPressReporteComparativo?.();
    else onPressServicio?.();
  };
  // HU15 · T41: con la inspección cerrada (el panel solo pasa el reporte entonces) el botón está VISIBLE; habilitado solo con el reporte aceptado.
  const paso = servicioActivo?.estado === 'inspeccion_inicial' && reporteTarjeta ? motivoLlevarAlLavadero(reporteTarjeta.estado) : null;
  const vehiculo = servicioActivo ? obtenerVehiculo(servicioActivo) : null;
  const clienteNombre = servicioActivo ? obtenerClienteNombre(servicioActivo) : '';
  const tipoLavado = servicioActivo ? obtenerTipoLavadoNombre(servicioActivo) : '';
  const lavadero = servicioActivo ? obtenerLavadero(servicioActivo) : null;
  const estadoInfo = servicioActivo ? formatearEstado(servicioActivo.estado) : null;

  const gananciaMonto = servicioActivo?.precio
    ? Math.round(Number(servicioActivo.precio) * COMISION_CONDUCTOR)
    : Math.round(50000 * COMISION_CONDUCTOR);

  const gananciaFormateada = new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(gananciaMonto);

  return (
    <View style={styles.contenedor}>
      {/* Cabecera de la sección */}
      <View style={styles.cabecera}>
        <View style={styles.filaTitulo}>
          <Text style={styles.tituloSeccion}>Servicios Asignados</Text>
          <View style={styles.pillPendientes}>
            <Text style={styles.textoPendientes}>
              {servicioActivo ? '1 activo' : '0 pendientes'}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.botonFiltros}
          activeOpacity={0.7}
          onPress={onPressFiltros}
        >
          <MaterialCommunityIcons name="tune-variant" size={11.5} color={colores.azul} />
          <Text style={styles.textoFiltros}>Filtros auto</Text>
        </TouchableOpacity>
      </View>

      {/* Si hay un servicio activo asignado, se muestra la tarjeta enriquecida y moderna */}
      {servicioActivo ? (
        <View style={styles.tarjetaActiva}>
        {/* La zona de información abre el detalle; los botones de abajo son HERMANOS de este contenedor pulsable (no hijos), así un
            toque en un botón nunca dispara también el de la tarjeta. */}
        <TouchableOpacity
          activeOpacity={0.92}
          onPress={onPressServicio}
          accessibilityRole="button"
          accessibilityHint="Abre el detalle del servicio"
        >
          {/* Barra superior de acento activo */}
          <View style={styles.barraSuperiorActiva} />

          <View style={[styles.cuerpoTarjeta, acciones && styles.cuerpoConAcciones]}>
            {/* Cabecera con Badge de Asignado y GPS en Vivo */}
            <View style={styles.filaCabeceraTarjeta}>
              <View style={styles.badgeServicioActivo}>
                <MaterialCommunityIcons name="check-decagram" size={14} color="#0284C7" />
                <Text style={styles.badgeTextoActivo}>SERVICIO ASIGNADO</Text>
              </View>

              <View style={styles.badgeGpsEnVivo}>
                <View style={styles.puntoGpsActivo} />
                <MaterialCommunityIcons name="crosshairs-gps" size={13} color="#059669" />
                <Text style={styles.textoGpsEnVivo}>GPS en ruta</Text>
              </View>
            </View>

            {/* Ganancia estimada prominente idéntica al estilo de oferta */}
            <View style={styles.seccionGanancia}>
              <Text style={styles.etiquetaGanancia}>Tu ganancia estimada</Text>
              <Text style={styles.montoGanancia}>{gananciaFormateada}</Text>
            </View>

            {/* Separador sutil */}
            <View style={styles.separador} />

            {/* Vehículo con placa colombiana y cliente */}
            <View style={styles.filaVehiculo}>
              <View style={styles.placaBadge}>
                <Text style={styles.placaPais}>COLOMBIA</Text>
                <Text style={styles.placaTexto}>
                  {vehiculo?.placa || 'COLOMBIA'}
                </Text>
              </View>

              <View style={styles.infoVehiculo}>
                <View style={styles.filaModeloYPaquete}>
                  <Text style={styles.modeloTexto} numberOfLines={1}>
                    {vehiculo?.marca} {vehiculo?.linea}
                  </Text>
                  {tipoLavado ? (
                    <View style={styles.badgeTipoLavado}>
                      <Text style={styles.textoTipoLavado} numberOfLines={1}>{tipoLavado}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.clienteTexto} numberOfLines={1}>
                  Cliente: {clienteNombre}
                </Text>
              </View>
            </View>

            {/* Sección de Ruta y Punto de Recogida + Lavadero Aliado */}
            <View style={styles.seccionRuta}>
              {/* 1. Punto de Recogida */}
              <View style={styles.itemRuta}>
                <View style={styles.iconoPuntoRecogida}>
                  <MaterialCommunityIcons name="map-marker" size={17} color="#0284C7" />
                </View>
                <View style={styles.datosPunto}>
                  <Text style={styles.tituloPunto}>Punto de recogida</Text>
                  <Text style={styles.direccionTexto} numberOfLines={2}>
                    {servicioActivo.direccion_recogida}
                  </Text>
                </View>
              </View>

              {/* Conector de ruta */}
              <View style={styles.lineaConectorRuta} />

              {/* 2. Lavadero Aliado de Destino */}
              <View style={styles.itemRuta}>
                <View style={styles.iconoPuntoLavadero}>
                  <MaterialCommunityIcons name="storefront-outline" size={16} color="#0D9488" />
                </View>
                <View style={styles.datosPunto}>
                  <Text style={styles.tituloLavadero}>
                    Lavadero aliado{lavadero && lavadero.nombre !== 'Lavadero Aliado' ? ` · ${lavadero.nombre}` : ''}
                  </Text>
                  <Text style={styles.direccionTexto} numberOfLines={2}>
                    {lavadero?.direccion || 'Asignación automática más cercana'}
                  </Text>
                </View>
              </View>

              {/* Estado actual del servicio */}
              {estadoInfo ? (
                <View style={styles.filaEstadoActual}>
                  <View style={[styles.pillEstado, { backgroundColor: estadoInfo.fondo }]}>
                    <MaterialCommunityIcons name={estadoInfo.icono} size={14} color={estadoInfo.color} />
                    <Text style={[styles.textoEstado, { color: estadoInfo.color }]}>
                      {estadoInfo.texto}
                    </Text>
                  </View>
                  <Text style={styles.idServicioTexto}>
                    #{servicioActivo.id.slice(0, 8).toUpperCase()}
                  </Text>
                </View>
              ) : null}
            </View>

          </View>
        </TouchableOpacity>

        {/* HU13 · T53: botones según el estado del servicio (ver accionesTarjeta.ts). */}
        {acciones ? (
          <View style={styles.zonaAcciones}>
            {acciones.sello ? (
              <View style={styles.selloCompleto} accessible accessibilityLabel={acciones.sello}>
                <MaterialCommunityIcons name="check-circle" size={20} color="#059669" />
                <Text style={styles.textoSelloCompleto}>{acciones.sello}</Text>
              </View>
            ) : null}

            {acciones.principal ? (
              <>
                <TouchableOpacity
                  style={styles.botonAccionPrincipal}
                  activeOpacity={0.85}
                  onPress={() => pulsar(acciones.principal as AccionTarjeta)}
                  accessibilityRole="button"
                  accessibilityLabel={acciones.principal.etiqueta}
                >
                  <Text style={styles.textoBotonAccion} numberOfLines={2}>
                    {servicioActivo.estado === 'en_camino_lavadero'
                      ? 'Registrar llegada al lavadero'
                      : servicioActivo.estado === 'en_lavadero'
                        ? 'Tomar evidencia e iniciar lavado'
                        : servicioActivo.estado === 'lavado_en_proceso'
                          ? 'Ver estado del lavado'
                          : acciones.principal.texto}
                  </Text>
                  <MaterialCommunityIcons
                    name={
                      servicioActivo.estado === 'en_camino_lavadero'
                        ? 'store-marker-outline'
                        : servicioActivo.estado === 'en_lavadero'
                          ? 'camera-plus-outline'
                          : servicioActivo.estado === 'lavado_en_proceso'
                            ? 'water'
                            : 'arrow-right'
                    }
                    size={18}
                    color={colores.blanco}
                  />
                </TouchableOpacity>
                {acciones.ayuda ? <Text style={styles.ayudaAccion}>{acciones.ayuda}</Text> : null}
              </>
            ) : null}

            {paso ? (
              <>
                <TouchableOpacity
                  style={[styles.botonLavadero, (!paso.habilitado || llevandoAlLavadero) && styles.botonLavaderoInactivo]}
                  activeOpacity={0.85}
                  disabled={!paso.habilitado || llevandoAlLavadero === true}
                  onPress={onPressLlevarAlLavadero}
                  accessibilityRole="button"
                  accessibilityLabel={`Llevar al lavadero. ${paso.motivo ?? 'El cliente aceptó el reporte.'}`}
                  accessibilityState={{ disabled: !paso.habilitado || llevandoAlLavadero === true, busy: llevandoAlLavadero === true }}
                >
                  <MaterialCommunityIcons name="car-arrow-right" size={18} color={colores.blanco} />
                  <Text style={styles.textoBotonAccion}>{llevandoAlLavadero ? 'Enviando…' : 'Llevar al lavadero'}</Text>
                </TouchableOpacity>
                {paso.motivo ? <Text style={styles.ayudaAccion}>{paso.motivo}</Text> : null}
                {errorLlevarAlLavadero ? <Text style={styles.errorLavadero}>{errorLlevarAlLavadero}</Text> : null}
              </>
            ) : null}

            {acciones.secundaria ? (
              <TouchableOpacity
                style={styles.botonAccionSecundaria}
                activeOpacity={0.7}
                onPress={() => pulsar(acciones.secundaria as AccionTarjeta)}
                accessibilityRole="button"
                accessibilityLabel={acciones.secundaria.etiqueta}
              >
                <Text style={styles.textoBotonSecundario} numberOfLines={2}>
                  {acciones.secundaria.texto}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
        </View>
      ) : (
        /* Tarjeta de estado vacío alineada con el estilo de HomeCliente */
        <View style={styles.tarjetaVacia}>
          <View style={styles.circuloIcono}>
            <MaterialCommunityIcons name="key-variant" size={24} color={colores.azul} />
          </View>

          <View style={styles.bloqueTextos}>
            <Text style={styles.tituloVacio}>Sin servicios en cola</Text>
            <Text style={styles.descripcionVacia}>
              Mantén el volumen activado. Al asignarse un vehículo verás la ruta, tipo de lavado y valor garantizado.
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    gap: 12,
  },
  cabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  filaTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  tituloSeccion: {
    ...tipografia.cuerpoFuerte,
    fontSize: 16.5,
    fontWeight: '700',
    color: colores.texto,
    letterSpacing: -0.3,
  },
  pillPendientes: {
    backgroundColor: colores.espuma,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  textoPendientes: {
    ...tipografia.ayuda,
    fontSize: 10.5,
    color: colores.azulProfundo,
    fontWeight: '600',
  },
  botonFiltros: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colores.espuma,
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 8,
    flexShrink: 0,
  },
  textoFiltros: {
    ...tipografia.ayuda,
    fontSize: 10.5,
    color: colores.azul,
    fontWeight: '600',
  },
  tarjetaVacia: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 18,
    gap: 14,
    borderWidth: 1,
    borderColor: colores.borde,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  circuloIcono: {
    width: 44,
    height: 44,
    borderRadius: radio.campo,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bloqueTextos: {
    flex: 1,
    gap: 4,
  },
  tituloVacio: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
  },
  descripcionVacia: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
    lineHeight: 21,
  },
  tarjetaActiva: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    borderWidth: 1.5,
    borderColor: '#BAE6FD',
    overflow: 'hidden',
    shadowColor: colores.azulProfundo,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 5,
    marginBottom: 4,
  },
  barraSuperiorActiva: {
    height: 5,
    backgroundColor: '#0284C7',
    width: '100%',
  },
  cuerpoTarjeta: {
    padding: 18,
    gap: 13,
  },
  filaCabeceraTarjeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badgeServicioActivo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#E0F2FE',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 20,
  },
  badgeTextoActivo: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
    letterSpacing: 0.5,
  },
  badgeGpsEnVivo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    paddingVertical: 4.5,
    paddingHorizontal: 9,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  puntoGpsActivo: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  textoGpsEnVivo: {
    fontSize: 11,
    fontWeight: '700',
    color: '#047857',
  },
  seccionGanancia: {
    alignItems: 'flex-start',
  },
  etiquetaGanancia: {
    fontSize: 12.5,
    color: colores.textoSuave,
    fontWeight: '500',
  },
  montoGanancia: {
    fontSize: 27,
    fontWeight: '800',
    color: '#059669',
    marginTop: 2,
    letterSpacing: -0.5,
  },
  separador: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 1,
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
    paddingVertical: 3,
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
    gap: 2,
  },
  filaModeloYPaquete: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  modeloTexto: {
    fontSize: 15.5,
    fontWeight: '700',
    color: colores.texto,
  },
  badgeTipoLavado: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  textoTipoLavado: {
    fontSize: 10.5,
    fontWeight: '600',
    color: colores.azulProfundo,
  },
  clienteTexto: {
    fontSize: 12.5,
    color: colores.textoSuave,
  },
  seccionRuta: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  itemRuta: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  iconoPuntoRecogida: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  lineaConectorRuta: {
    width: 2,
    height: 14,
    backgroundColor: '#CBD5E1',
    marginLeft: 13,
    marginVertical: 1,
  },
  iconoPuntoLavadero: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  tituloLavadero: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0D9488',
  },
  datosPunto: {
    flex: 1,
  },
  tituloPunto: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0369A1',
  },
  direccionTexto: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colores.texto,
    marginTop: 2,
    lineHeight: 18,
  },
  filaEstadoActual: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#EDF2F7',
  },
  pillEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  textoEstado: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  idServicioTexto: {
    fontSize: 11,
    color: colores.textoSuave,
    fontWeight: '600',
  },
  botonAccionPrincipal: {
    backgroundColor: '#0284C7',
    borderRadius: radio.boton,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
    marginTop: 2,
    minHeight: 44,
  },
  textoBotonAccion: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colores.blanco,
    flexShrink: 1,
    textAlign: 'center',
  },
  // HU13 · T53: zona de botones, hermana de la zona pulsable de la tarjeta.
  cuerpoConAcciones: {
    paddingBottom: 12,
  },
  zonaAcciones: {
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 10,
  },
  botonAccionSecundaria: {
    minHeight: 44,
    borderRadius: radio.boton,
    borderWidth: 1.5,
    borderColor: '#0284C7',
    backgroundColor: colores.blanco,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoBotonSecundario: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0284C7',
    flexShrink: 1,
    textAlign: 'center',
  },
  botonLavadero: {
    backgroundColor: colores.azul,
    borderRadius: radio.boton,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
    minHeight: 48,
  },
  botonLavaderoInactivo: { opacity: 0.5 },
  errorLavadero: { ...tipografia.detalle, color: colores.error, textAlign: 'center' },
  ayudaAccion: {
    fontSize: 12,
    color: colores.textoSuave,
    textAlign: 'center',
  },
  selloCompleto: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radio.boton,
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 16,
  },
  textoSelloCompleto: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#059669',
  },
});
