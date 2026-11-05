import React, { useState, useCallback, useEffect } from 'react';
import { StyleSheet, View, ScrollView, Pressable, Text, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, useFocusEffect, type Href } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores } from '@/core/ui/tema';
import { useChatNotificaciones } from '@/features/chat/application/ChatNotificacionesContext';
import { getMisDatosBancarios } from '@/features/cuenta/infrastructure/datosBancariosApi';
import { abrirCanalDatosBancarios } from '@/features/cuenta/infrastructure/canalDatosBancarios';
import type { DatosBancariosRespuesta } from '@/features/cuenta/domain/datosBancarios';
import { usePanelConductor } from '../application/usePanelConductor';
import { EncabezadoConductor } from './EncabezadoConductor';
import { BarraDisponibilidad } from './BarraDisponibilidad';
import { TarjetasMetricas } from './TarjetasMetricas';
import { MapaDemandaConductor } from './MapaDemandaConductor';
import { ModuloServiciosAsignados } from './ModuloServiciosAsignados';
import { ModuloInspeccionIA } from './ModuloInspeccionIA';
import { ModalProximamente } from './ModalProximamente';
import { useAsignaciones } from '../application/useAsignaciones';
import { AsignacionCard } from './AsignacionCard';
import { destinoDeInspeccion, MENSAJE_SIN_SERVICIO_PARA_INSPECCIONAR } from '@/features/inspeccion/domain/acceso';
import { useAvanceInspeccion } from '@/features/inspeccion/application/useAvanceInspeccion';
import { useAvanceInspeccionFinal } from '@/features/inspeccion/application/useAvanceInspeccionFinal';
import { destinoDeInspeccionFinal } from '@/features/inspeccion/domain/inspeccionFinal';
import { useAvisosReporte } from '@/features/reporte-inicial/application/useAvisosReporte';
import { useNotificacionesReporte } from '@/features/reporte-inicial/application/NotificacionesReporteContext';
import { useLlevarAlLavadero } from '@/features/reporte-inicial/application/useLlevarAlLavadero';
import { useReporteTarjeta } from '@/features/reporte-inicial/application/useReporteTarjeta';
import { BannerAvisosReporte } from '@/features/reporte-inicial/presentation/BannerAvisosReporte';

// HU13 · T53: tiempo (ms) durante el que se ignora un segundo toque en los botones de inspección.
const BLOQUEO_DOBLE_TOQUE_MS = 1000;

export function PanelConductor() {
  const insets = useSafeAreaInsets();
  const {
    user,
    infoLicencia,
    enLinea,
    gpsActivo,
    ubicacion,
    servicioActivo,
    servicioEnCurso,
    conductorId,
    cargarServicioActivo,
    actualizandoDisponibilidad,
    cambiarDisponibilidad,
    modalVisible,
    modalContenido,
    abrirModal,
    cerrarModal,
    ganancias,
    cargarGanancias,
  } = usePanelConductor();

  const [datosBancarios, setDatosBancarios] = useState<DatosBancariosRespuesta | null>(null);
  const [errorBancarios, setErrorBancarios] = useState(false);

  const cargarBancarios = useCallback(async () => {
    try {
      setErrorBancarios(false);
      const data = await getMisDatosBancarios();
      setDatosBancarios(data);
    } catch {
      setErrorBancarios(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void cargarBancarios();
    }, [cargarBancarios])
  );

  // Escuchar en tiempo real cambios de aprobación/estado en datos_bancarios (HU40)
  useEffect(() => {
    if (!user?.id) return;
    let activo = true;
    let canalRef: { cerrar: () => void } | null = null;

    abrirCanalDatosBancarios(user.id, () => {
      if (activo) {
        void cargarBancarios();
      }
    }).then((canal) => {
      if (activo) {
        canalRef = canal;
      } else {
        canal.cerrar();
      }
    });

    return () => {
      activo = false;
      canalRef?.cerrar();
    };
  }, [user?.id, cargarBancarios]);

  // HU13 · T53: avance (n/10) de la inspección para la tarjeta; solo se consulta con el servicio en inspeccion_inicial.
  const avanceInspeccion = useAvanceInspeccion(servicioActivo?.id ?? null, servicioActivo?.estado ?? null);
  // HU18: avance de la inspección final (solo se consulta con el servicio en camino de regreso).
  const avanceFinal = useAvanceInspeccionFinal(servicioActivo?.id ?? null, servicioActivo?.estado ?? null);

  // HU15: estado del reporte de estado inicial para la tarjeta (solo con la inspección cerrada) y avisos de las respuestas del cliente (banner).
  const reporteTarjeta = useReporteTarjeta(servicioActivo?.id ?? null, avanceInspeccion?.cerrada === true);
  const avisosReporte = useAvisosReporte(true);
  // HU15 · T41: «Llevar al lavadero»; tras intentarlo se relee el servicio activo (el estado cambia, o se muestra el motivo del servidor).
  const llevarAlLavadero = useLlevarAlLavadero(servicioActivo?.id ?? null, cargarServicioActivo);
  const abrirReporte = (servicioId: string) => router.push(`/reporte-inicial/${encodeURIComponent(servicioId)}` as Href);

  // HU13: abre la inspección guiada del servicio activo (en camino a recoger o en inspección inicial). Lo usan «Nueva Inspección» y
  // los botones de la tarjeta del servicio.
  // Un doble toque rápido no debe empujar la pantalla de inspección dos veces: bloqueo breve con una referencia (sin dependencias).
  const abriendoInspeccion = React.useRef(false);
  const abrirInspeccion = () => {
    if (abriendoInspeccion.current) return;
    abriendoInspeccion.current = true;
    setTimeout(() => {
      abriendoInspeccion.current = false;
    }, BLOQUEO_DOBLE_TOQUE_MS);
    const destino = destinoDeInspeccion(servicioActivo);
    if (destino) router.push(destino);
    else abrirModal('Inspección de Vehículo', MENSAJE_SIN_SERVICIO_PARA_INSPECCIONAR);
  };

  // HU19: el reporte comparativo del servicio (con la inspección final cerrada).
  const abrirReporteComparativo = () => {
    if (servicioActivo) router.push(`/reporte-comparativo/${encodeURIComponent(servicioActivo.id)}` as Href);
  };

  const abrirInspeccionFinal = () => {
    if (abriendoInspeccion.current) return;
    abriendoInspeccion.current = true;
    setTimeout(() => {
      abriendoInspeccion.current = false;
    }, BLOQUEO_DOBLE_TOQUE_MS);
    const destino = destinoDeInspeccionFinal(servicioActivo);
    if (destino) router.push(destino as unknown as Href);
  };

  const {
    ofertas,
    aceptar: aceptarOferta,
    rechazar: rechazarOferta,
    cargando: cargandoOfertas,
  } = useAsignaciones(conductorId);

  const destinoMapa =
    servicioActivo && servicioActivo.latitud_recogida && servicioActivo.longitud_recogida
      ? {
          latitud: servicioActivo.latitud_recogida,
          longitud: servicioActivo.longitud_recogida,
          titulo: 'Recogida de vehículo',
          tipo: 'recogida' as const,
        }
      : null;

  const manejarPressLicencia = () => {
    if (infoLicencia.estado === 'sin_registrar') {
      router.push({
        pathname: '/(app)/perfil',
        params: { seccion: 'licencia' },
      });
      return;
    }
    abrirModal(
      `Estado: ${infoLicencia.etiqueta}`,
      infoLicencia.descripcion,
    );
  };

  const manejarCambioDisponibilidad = () => {
    if (enLinea) {
      if (servicioEnCurso) {
        abrirModal(
          'Servicio en curso',
          'Tienes un servicio activo asignado. Por seguridad y trazabilidad del cliente, no puedes pausar tu disponibilidad ni desactivar el GPS hasta entregar el vehículo.',
        );
        return;
      }
      cambiarDisponibilidad();
      return;
    }

    if (infoLicencia.estado === 'sin_registrar') {
      abrirModal(
        'Licencia no registrada',
        'Aún no has registrado tu licencia de conducción. Para poder ponerte en línea y recibir solicitudes de servicios en LavaCarTi, primero debes escanear y validar tu licencia física oficial.',
      );
      return;
    }

    if (infoLicencia.estado === 'en_revision') {
      abrirModal(
        'Licencia en revisión',
        'Tu licencia de conducción se encuentra en proceso de validación ante el RUNT y consulta de antecedentes. Podrás ponerte en línea una vez sea aprobada por el sistema.',
      );
      return;
    }

    if (infoLicencia.estado === 'rechazado') {
      abrirModal(
        'Licencia no aprobada',
        'Tu licencia de conducción presentó inconsistencias durante la validación oficial. Por favor realiza un nuevo escaneo con fotos nítidas en tu perfil para poder habilitar tu disponibilidad.',
      );
      return;
    }

    if (errorBancarios) {
      abrirModal(
        'Error de verificación bancaria',
        'No pudimos verificar el estado de tus datos bancarios debido a un problema de conexión. Por favor reintenta en unos momentos.',
      );
      return;
    }

    if (!datosBancarios || !datosBancarios.registrado || datosBancarios.estado_verificacion === 'sin_registrar') {
      abrirModal(
        'Cuenta bancaria requerida',
        'Para poder colocarte en línea y recibir asignaciones de servicios, debes registrar tus datos bancarios y subir tu certificación oficial.',
      );
      return;
    }

    if (datosBancarios.estado_verificacion === 'pendiente') {
      abrirModal(
        'Cuenta bancaria en revisión',
        'Tus datos bancarios y certificación están en proceso de verificación por la administración. Podrás colocarte en línea una vez sea aprobada.',
      );
      return;
    }

    cambiarDisponibilidad();
  };

  const nombreConductor = user?.names || '';
  const { conteoNoLeidas } = useChatNotificaciones();
  const { noLeidas: noLeidasReporte } = useNotificacionesReporte();
  const [refrescando, setRefrescando] = useState(false);
  const alRefrescar = useCallback(async () => {
    setRefrescando(true);
    await Promise.all([
      cargarServicioActivo(),
      cargarGanancias(),
      cargarBancarios(),
    ]);
    setRefrescando(false);
  }, [cargarServicioActivo, cargarGanancias, cargarBancarios]);

  return (
    <View style={styles.raiz}>
      {/* Encabezado fijo con marca, campana, avatar y saludo prominente */}
      <EncabezadoConductor
        infoLicencia={infoLicencia}
        nombreConductor={nombreConductor}
        pendientes={conteoNoLeidas + noLeidasReporte}
        datosBancarios={datosBancarios}
        onPressLicencia={manejarPressLicencia}
        onPressBancario={() => (router.navigate ? router.navigate('/datos-bancarios' as any) : router.push('/datos-bancarios' as any))}
        onPressNotificaciones={() => router.push('/notificaciones' as Href)}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.contenido, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refrescando}
            onRefresh={alRefrescar}
            colors={[colores.azul]}
            tintColor={colores.azul}
          />
        }
      >
        <View style={styles.columna}>
          {/* Banner de datos bancarios pendientes de aprobación o registro (HU40) */}
          {datosBancarios && (!datosBancarios.registrado || datosBancarios.estado_verificacion !== 'aprobado') ? (
            <Pressable
              style={styles.bannerBancario}
              onPress={() => (router.navigate ? router.navigate('/datos-bancarios' as any) : router.push('/datos-bancarios' as any))}
              accessibilityRole="button"
              accessibilityLabel="Información bancaria"
            >
              <View style={styles.bannerBancarioIcono}>
                <MaterialCommunityIcons
                  name={!datosBancarios.registrado || datosBancarios.estado_verificacion === 'sin_registrar' ? 'bank-outline' : 'clock-outline'}
                  size={24}
                  color="#D97706"
                />
              </View>
              <View style={styles.bannerBancarioTexto}>
                <Text style={styles.bannerBancarioTitulo}>
                  {!datosBancarios.registrado || datosBancarios.estado_verificacion === 'sin_registrar'
                    ? 'Información bancaria requerida'
                    : 'Cuenta bancaria en revisión'}
                </Text>
                <Text style={styles.bannerBancarioDesc}>
                  {!datosBancarios.registrado || datosBancarios.estado_verificacion === 'sin_registrar'
                    ? 'Registra tu cuenta y certificación para activar tu disponibilidad y recibir pagos.'
                    : 'Tus datos y certificación están siendo revisados por el administrador. Podrás ponerte en línea cuando sean aprobados.'}
                </Text>
              </View>
              <MaterialCommunityIcons
                name="chevron-right"
                size={24}
                color="#D97706"
              />
            </Pressable>
          ) : null}

          {/* Ofertas de Asignación en Tiempo Real (HU08) */}
          {ofertas.map((oferta) => (
            <AsignacionCard
              key={oferta.servicioId}
              oferta={oferta}
              cargando={cargandoOfertas[oferta.servicioId]}
              onAceptar={async (id) => {
                const res = await aceptarOferta(id);
                if (res.ok) {
                  void cargarServicioActivo();
                  abrirModal(
                    '¡Servicio Asignado!',
                    'Has sido asignado a este servicio. Dirígete al punto de recogida para atender al cliente.',
                  );
                } else if (res.mensajeError) {
                  abrirModal('Asignación no completada', res.mensajeError);
                }
              }}
              onRechazar={async (id) => {
                await rechazarOferta(id);
              }}
            />
          ))}

          {/* Barra de estado y disponibilidad (Bloqueada si licencia no aprobada o cuenta bancaria no aprobada por admin) */}
          <BarraDisponibilidad
            enLinea={enLinea}
            bloqueado={
              infoLicencia.estado !== 'aprobado' ||
              (datosBancarios !== null && (!datosBancarios.registrado || datosBancarios.estado_verificacion !== 'aprobado'))
            }
            gpsActivo={gpsActivo}
            servicioEnCurso={servicioEnCurso}
            actualizando={actualizandoDisponibilidad}
            onCambiarDisponibilidad={manejarCambioDisponibilidad}
            onPressGps={() => {
              if (gpsActivo) {
                abrirModal(
                  'Transmisión GPS Activa',
                  servicioEnCurso
                    ? 'Tu posición se transmite en tiempo real durante todo el traslado del vehículo hacia el lavadero y de regreso al cliente.'
                    : 'GPS activo y transmitiendo posición. Estás en línea listo para recibir asignaciones cercanas.',
                );
              } else {
                abrirModal(
                  'Transmisión GPS Inactiva',
                  'El GPS se activará automáticamente al pulsar «Ponerme en línea» una vez tu licencia de conducción sea aprobada.',
                );
              }
            }}
          />

          {/* Métricas rápidas del día (Hoy $0 COP, 0 Servicios completados - Rating eliminado) */}
          <TarjetasMetricas
            saldoPendiente={ganancias?.saldoPendiente ?? 0}
            saldoLiquidado={ganancias?.saldoLiquidado ?? 0}
            totalGanado={ganancias?.totalGanado ?? 0}
            serviciosCompletados={ganancias?.serviciosCompletados ?? 0}
            liquidaciones={ganancias?.liquidaciones ?? []}
          />

          {/* Mapa interactivo y visualizador de demanda */}
          <MapaDemandaConductor
            gpsActivo={gpsActivo}
            ubicacion={ubicacion}
            destino={destinoMapa}
            onAccionTrafico={() =>
              abrirModal(
                'Estado del Tráfico',
                'Tráfico fluido en tu cuadrante actual. No se reportan congestiones severas en la ruta.',
              )
            }
          />

          {/* HU15: respuestas del cliente a los reportes de estado inicial que el conductor todavía no vio. */}
          <BannerAvisosReporte avisos={avisosReporte} onAbrir={abrirReporte} />

          {/* Sección de Servicios Asignados (Muestra servicio activo si existe o estado vacío) */}
          <ModuloServiciosAsignados
            servicioActivo={servicioActivo}
            onPressServicio={() => {
              if (servicioActivo) {
                router.push(`/(app)/servicios/${servicioActivo.id}` as Href);
              }
            }}
            onPressInspeccion={abrirInspeccion}
            onPressInspeccionFinal={abrirInspeccionFinal}
            onPressReporteComparativo={abrirReporteComparativo}
            avanceInspeccion={avanceInspeccion}
            avanceFinal={
              servicioActivo?.estado === 'en_camino_regreso' ? { comprobacion: avanceFinal.comprobacion, avance: avanceFinal.avance } : null
            }
            reporteTarjeta={reporteTarjeta}
            onPressLlevarAlLavadero={() => void llevarAlLavadero.llevar()}
            llevandoAlLavadero={llevarAlLavadero.enviando}
            errorLlevarAlLavadero={llevarAlLavadero.error}
            onPressReporte={() => {
              if (servicioActivo) abrirReporte(servicioActivo.id);
            }}
            onPressFiltros={() =>
              abrirModal(
                'Filtros de Servicios',
                'Próximamente se implementará: Filtros automáticos por zona y tipo de vehículo.',
              )
            }
          />

          {/* Módulo de Inspección & Reportes de IA */}
          <ModuloInspeccionIA
            onPressInspeccion={abrirInspeccion}
            onPressReportes={() => {
              if (servicioActivo?.estado === 'en_camino_regreso' && avanceFinal.avance?.cerrada === true) abrirReporteComparativo();
              else abrirModal('Reporte comparativo', 'El reporte comparativo (antes y después) está disponible cuando cierras la inspección final del servicio.');
            }}
          />
        </View>
      </ScrollView>

      {/* Modal informativo reutilizable */}
      <ModalProximamente
        visible={modalVisible}
        titulo={modalContenido?.titulo}
        descripcion={modalContenido?.descripcion}
        onCerrar={cerrarModal}
      />
    </View>

  );
}

const styles = StyleSheet.create({
  raiz: {
    flex: 1,
    backgroundColor: colores.fondo,
  },
  scroll: {
    flex: 1,
  },
  contenido: {
    flexGrow: 1,
  },
  columna: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 20,
  },
  bannerBancario: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 16,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  bannerBancarioIcono: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  bannerBancarioTexto: {
    flex: 1,
  },
  bannerBancarioTitulo: {
    fontSize: 14,
    fontWeight: '700',
    color: '#92400E',
  },
  bannerBancarioDesc: {
    fontSize: 12,
    color: '#B45309',
    marginTop: 2,
    lineHeight: 16,
  },
});
