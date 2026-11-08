import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { botonesDetalle, clasificarErrorAccion, motivoSiNoPuedeCancelar } from '@/features/servicios/domain/acciones-ui';
import type { ServicioDetalle } from '@/features/servicios/domain/detalle';
import { filasDetalle } from '@/features/servicios/domain/tarjeta';
import { estadoHttp } from '@/features/servicios/infrastructure/errores-http';
import { consultarDevolucion, getServicio, type ServicioCancelado } from '@/features/servicios/infrastructure/servicios.api';
import { textoResultado } from '@/features/servicios/domain/cancelacion';
import { HojaCancelacion } from '@/features/servicios/presentation/HojaCancelacion';
import { ResumenSolicitud } from '@/features/servicios/presentation/ResumenSolicitud';
import { progresoServicio } from '@/features/home/domain/progreso';
import { useServicioEnVivo } from '@/features/trazabilidad/application/useServicioEnVivo';
import { useTrazabilidad } from '@/features/trazabilidad/application/useTrazabilidad';
import { construirLineaDeTiempo } from '@/features/trazabilidad/domain/lineaDeTiempo';
import { IndicadorConexion } from '@/features/trazabilidad/presentation/IndicadorConexion';
import { LineaDeTiempo } from '@/features/trazabilidad/presentation/LineaDeTiempo';
import { MapaSeguimientoCliente } from '@/features/servicios/presentation/MapaSeguimientoCliente';
import { BotonAccesoChat } from '@/features/chat/presentation/BotonAccesoChat';
import { useAuth } from '@/features/auth/application/AuthContext';
import {
  consultarHistorialConductor,
  consultarServicioActivoConductor,
  type ServicioActivoConductorDetalle,
} from '@/features/didit/infrastructure/didit-licencia-api';
import { PantallaDetalleServicioConductor } from '@/features/conductor/presentation/PantallaDetalleServicioConductor';
import { usePendientesReporte } from '@/features/reporte-inicial/application/usePendientesReporte';
import { BannerReportePendiente } from '@/features/reporte-inicial/presentation/BannerReportePendiente';
// HU19: aviso del reporte comparativo que espera la respuesta del cliente.
import { useEstadoReporteComparativo } from '@/features/reporte-comparativo/application/useEstadoReporteComparativo';
import { BannerReporteFinal } from '@/features/reporte-comparativo/presentation/BannerReporteFinal';
import { SeccionAvanceLavado } from '@/features/servicios/presentation/SeccionAvanceLavado';
import {
  tieneEvidenciasVisibles,
  useEvidenciasCliente,
} from '@/features/servicios/application/useEvidenciasCliente';
import { BannerEstadoPago } from '@/features/servicios/presentation/BannerEstadoPago';
import { ModalReintentarPago } from '@/features/servicios/presentation/ModalReintentarPago';
import { consultarEstadoPago } from '@/features/servicios/infrastructure/pagos.api';
import type { CotizacionDevolucion, SolicitudDevolucionRespuesta } from '@/features/servicios/domain/devolucion';
import { cotizarDevolucion } from '@/features/servicios/infrastructure/servicios.api';
import { ModalSolicitudDevolucion } from '@/features/servicios/presentation/ModalSolicitudDevolucion';

type Fase = 'cargando' | 'error' | 'noEncontrado' | 'listo';

const MSG_NO_ENCONTRADO = 'No encontramos este servicio';

// Detalle de un servicio (HU06, ampliación). Los botones y las alertas salen de `acciones`, que calcula el
// backend con su reloj: aquí no se usa la hora del teléfono. Al volver a la pantalla (por ejemplo, después de
// editar) se pide el detalle otra vez.
export default function DetalleServicioScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const esConductor = user?.role === 'conductor';

  const [fase, setFase] = useState<Fase>('cargando');
  const [servicio, setServicio] = useState<ServicioDetalle | null>(null);
  const [servicioConductor, setServicioConductor] = useState<ServicioActivoConductorDetalle | null>(null);
  const [mensajeError, setMensajeError] = useState('');
  // Falló una recarga pero ya hay datos en pantalla: se avisa sin taparlos.
  const [recargaFallida, setRecargaFallida] = useState(false);
  // La hoja de confirmación de la cancelación (HU29) cotiza al abrirse y envía la cancelación ella misma.
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [verificandoPago, setVerificandoPago] = useState(false);
  const [modalReintentarPagoVisible, setModalReintentarPagoVisible] = useState(false);
  // HU42: Solicitud de devolución por cancelación de servicio pagado (CA-09)
  const [cotizacionDevolucion, setCotizacionDevolucion] = useState<CotizacionDevolucion | null>(null);
  const [radicadoExistente, setRadicadoExistente] = useState<SolicitudDevolucionRespuesta | null>(null);
  const [modalDevolucionVisible, setModalDevolucionVisible] = useState(false);
  const [cargandoCotizacionDevolucion, setCargandoCotizacionDevolucion] = useState(false);
  const trazabilidad = useTrazabilidad(String(id));
  const hayDatos = useRef(false);
  // HU15: el reporte del estado del vehículo que espera la respuesta del cliente en ESTE servicio (banner).
  const { pendientes } = usePendientesReporte(!esConductor);
  const pendienteDeEste = pendientes.find((p) => p.servicioId === String(id)) ?? null;
  // HU19: el reporte comparativo (antes y después) que espera la respuesta del cliente en ESTE servicio.
  const { estado: estadoComparativo } = useEstadoReporteComparativo(String(id), !esConductor);

  // `dismissTo` regresa a la lista que ya está en la pila (sin apilar una copia); si se entró directo al detalle, la abre.
  const volverALista = useCallback(() => router.dismissTo('/servicios' as Href), [router]);

  // El 404 es igual para un servicio ajeno y uno inexistente.
  const mostrarNoEncontrado = useCallback(() => {
    setFase('noEncontrado');
    Alert.alert(MSG_NO_ENCONTRADO, undefined, [{ text: 'Aceptar', onPress: volverALista }], { cancelable: false });
  }, [volverALista]);

  const cargar = useCallback(async () => {
    try {
      if (esConductor) {
        // Consultar el servicio como conductor
        const res = await consultarServicioActivoConductor();
        if (res.servicio && res.servicio.id === String(id)) {
          setServicioConductor(res.servicio);
          hayDatos.current = true;
          setRecargaFallida(false);
          setFase('listo');
          return;
        }

        // Si no es el activo, buscarlo en el historial del conductor (backend)
        const historial = await consultarHistorialConductor();
        const data = historial.servicios.find((s: ServicioActivoConductorDetalle) => s.id === String(id));

        if (!data) {
          mostrarNoEncontrado();
          return;
        }

        setServicioConductor(data);
        hayDatos.current = true;
        setRecargaFallida(false);
        setFase('listo');
        return;

      }

      const svc = await getServicio(String(id));
      setServicio(svc);
      if (!esConductor && svc.estado === 'cancelado') {
        void consultarDevolucion(svc.id).then((rad) => setRadicadoExistente(rad));
      }
      hayDatos.current = true;
      setRecargaFallida(false);
      setFase('listo');
    } catch (error) {
      if (clasificarErrorAccion(estadoHttp(error)) === 'noEncontrado') {
        mostrarNoEncontrado();
      } else if (hayDatos.current) {
        setRecargaFallida(true);
      } else {
        setMensajeError(mensajeDeError(error));
        setFase('error');
      }
    }
  }, [id, esConductor, mostrarNoEncontrado]);

  const estadoActual = trazabilidad.datos?.estado ?? servicio?.estado ?? '';

  const {
    evidencias: evidenciasCliente,
    cargando: cargandoEvidencias,
    error: errorEvidencias,
    recargar: recargarEvidencias,
  } = useEvidenciasCliente(String(id), estadoActual);

  // Una sola recarga para toda la pantalla: detalle y trazabilidad en paralelo
  const { recargar: recargarTrazabilidad } = trazabilidad;
  const recargarTodo = useCallback(() => {
    void recargarEvidencias();
    return Promise.all([cargar(), recargarTrazabilidad()]).then(() => undefined);
  }, [cargar, recargarTrazabilidad, recargarEvidencias]);

  // Tiempo real: un cambio del servicio relee todo; si el canal se cae, el respaldo relee cada 15 s.
  const conexion = useServicioEnVivo(String(id), recargarTodo);

  // Al abrir y al volver (después de editar): detalle y seguimiento al día.
  useFocusEffect(
    useCallback(() => {
      void recargarTodo();
    }, [recargarTodo]),
  );

  // La hoja cerró sin cancelar (o después de un aviso, p. ej. «el servicio ya avanzó»): se actualiza el detalle.
  const cerrarHoja = () => {
    setHojaAbierta(false);
    void recargarTodo();
  };

  const alCancelar = (cancelado: ServicioCancelado) => {
    setHojaAbierta(false);
    setTimeout(() => {
      Alert.alert(
        'Servicio cancelado',
        textoResultado(cancelado.cancelacion),
        [{ text: 'Aceptar', onPress: volverALista }],
        { cancelable: true, onDismiss: volverALista },
      );
    }, 350);
  };

  const iniciarDevolucionDesdeHoja = (cot: CotizacionDevolucion) => {
    setHojaAbierta(false);
    setCotizacionDevolucion(cot);
    setTimeout(() => {
      setModalDevolucionVisible(true);
    }, 250);
  };

  const alNoEncontrado = () => {
    setHojaAbierta(false);
    mostrarNoEncontrado();
  };

  // «Cancelar servicio»: si el backend no lo permite (por el estado), la alerta con su motivo sin abrir nada; si lo
  // permite, se abre la hoja con el tiempo que falta y el costo antes de enviar.
  const pedirCancelacion = () => {
    if (!servicio) return;
    const motivo = motivoSiNoPuedeCancelar(servicio.acciones);
    if (motivo) {
      Alert.alert('No se puede cancelar', motivo);
      return;
    }
    setHojaAbierta(true);
  };

  const handleVerificarPago = async () => {
    if (!servicio) return;
    setVerificandoPago(true);
    try {
      const res = await consultarEstadoPago(servicio.id);
      if (res.estadoPago === 'pagado') {
        Alert.alert(
          '¡Pago Aprobado!',
          'Tu pago ha sido validado con éxito. Se procederá con la asignación del conductor.',
        );
        void recargarTodo();
      } else if (res.estadoPago === 'fallido') {
        Alert.alert(
          'Pago No Aprobado',
          'La transacción fue cancelada o rechazada por la pasarela.',
        );
        void recargarTodo();
      } else {
        Alert.alert(
          'Pago Pendiente',
          'Megapagos indica que el pago aún está en proceso de confirmación por tu entidad bancaria.',
        );
      }
    } catch {
      Alert.alert('Error', 'No pudimos verificar el estado del pago en este momento.');
    } finally {
      setVerificandoPago(false);
    }
  };

  const abrirSolicitudDevolucion = async () => {
    if (!servicio) return;
    if (radicadoExistente) {
      const cotSintetica: CotizacionDevolucion = {
        servicioId: radicadoExistente.servicioId ?? servicio.id,
        montoPagado: radicadoExistente.montoPagado ?? radicadoExistente.montoAbonado ?? (servicio.precio ?? 0),
        montoAbonado: radicadoExistente.montoAbonado ?? radicadoExistente.montoPagado ?? (servicio.precio ?? 0),
        esCancelacionTardia: Boolean(radicadoExistente.esCancelacionTardia),
        porcentajePenalizacion: radicadoExistente.porcentajePenalizacion ?? 0,
        montoPenalizacion: radicadoExistente.montoPenalizacion ?? 0,
        montoADevolver: radicadoExistente.montoADevolver ?? 0,
        datosPrecargados: {
          titularNombre: radicadoExistente.titularNombre ?? '',
          tipoDocumento: radicadoExistente.tipoDocumento ?? '',
          numeroDocumento: radicadoExistente.numeroDocumento ?? '',
          correoNotificacion: radicadoExistente.correoNotificacion ?? '',
          tieneCuentaPrevia: true,
          banco: radicadoExistente.banco,
          tipoCuenta: radicadoExistente.tipoCuenta,
          numeroCuentaMascara: radicadoExistente.numeroCuentaMascara,
        },
      };
      setCotizacionDevolucion(cotSintetica);
      setModalDevolucionVisible(true);
      return;
    }

    setCargandoCotizacionDevolucion(true);
    try {
      const [cot, rad] = await Promise.all([
        cotizarDevolucion(servicio.id),
        consultarDevolucion(servicio.id),
      ]);
      if (rad) setRadicadoExistente(rad);
      setCotizacionDevolucion(cot);
      setModalDevolucionVisible(true);
    } catch (e) {
      Alert.alert('Error', mensajeDeError(e));
    } finally {
      setCargandoCotizacionDevolucion(false);
    }
  };

  const botones = servicio ? botonesDetalle(servicio) : null;
  // El mismo «Paso N de 10» que la tarjeta de Inicio (`progresoServicio`); la trazabilidad es más fresca que el detalle.
  const paso = progresoServicio(estadoActual)?.texto ?? null;

  if (esConductor && servicioConductor && fase === 'listo') {
    return (
      <PantallaDetalleServicioConductor
        servicio={servicioConductor}
        onVolver={volverALista}
        onTransicionExitosa={() => void recargarTodo()}
      />
    );
  }

  return (
    <FondoLavado titulo="Detalle del servicio" subtitulo="Tu reserva de lavado" encabezadoFijo onVolver={volverALista}>
      {fase === 'cargando' ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
        </View>
      ) : fase === 'noEncontrado' ? (
        <View>
          <Aviso texto={MSG_NO_ENCONTRADO} />
          <Boton texto="Volver a mis servicios" onPress={volverALista} />
        </View>
      ) : fase === 'error' ? (
        <View>
          <Aviso texto={mensajeError} />
          <Boton texto="Reintentar" onPress={() => void recargarTodo()} />
        </View>
      ) : servicio && botones ? (
        <>
          {recargaFallida ? (
            <Aviso tipo="info" texto="No pudimos actualizar el detalle. Revisa tu conexión; te mostramos lo último que conocíamos" />
          ) : null}
          {!esConductor ? (
            <BannerEstadoPago
              estadoServicio={servicio.estado}
              estadoPago={servicio.estadoPago}
              onReintentar={() => setModalReintentarPagoVisible(true)}
              onVerificar={() => void handleVerificarPago()}
              verificando={verificandoPago}
            />
          ) : null}
          {!esConductor && servicio.estado === 'cancelado' && (servicio.estadoPago === 'pagado' || servicio.estadoPago === 'reembolsado' || !!radicadoExistente) ? (
            radicadoExistente ? (
              <View style={styles.cardDevolucion}>
                <Aviso
                  tipo={radicadoExistente.estado === 'rechazado' ? 'error' : 'info'}
                  texto={
                    radicadoExistente.estado === 'reembolsado'
                      ? `Reembolso completado (Radicado: ${radicadoExistente.radicado}). El dinero fue transferido a tu cuenta bancaria${radicadoExistente.referenciaTransferencia ? ` (Ref: ${radicadoExistente.referenciaTransferencia})` : ''}.`
                      : radicadoExistente.estado === 'en_proceso'
                        ? `Solicitud de reembolso en proceso (Radicado: ${radicadoExistente.radicado}). La transferencia bancaria se encuentra en trámite.`
                        : radicadoExistente.estado === 'rechazado'
                          ? `Solicitud de reembolso rechazada (Radicado: ${radicadoExistente.radicado}). Motivo: ${radicadoExistente.motivoRechazo || 'Rechazado por administración'}.`
                          : `Solicitud de reembolso radicada: ${radicadoExistente.radicado}. El dinero será devuelto a tu cuenta en aproximadamente 15 días hábiles.`
                  }
                />
                <View style={{ marginTop: 8 }}>
                  <Boton
                    texto="Ver detalle de reembolso"
                    variante="secundario"
                    onPress={() => void abrirSolicitudDevolucion()}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.cardDevolucion}>
                <Aviso
                  tipo="info"
                  texto="Tu servicio fue cancelado pero ya tenía pago realizado. Radica tu solicitud de reembolso para transferir el dinero a tu cuenta bancaria."
                />
                <View style={{ marginTop: 8 }}>
                  <Boton
                    texto={cargandoCotizacionDevolucion ? 'Cargando cotización...' : 'Completar datos de reembolso'}
                    onPress={() => void abrirSolicitudDevolucion()}
                    deshabilitado={cargandoCotizacionDevolucion}
                  />
                </View>
              </View>
            )
          ) : null}
          <BannerReportePendiente pendiente={pendienteDeEste} onAbrir={() => router.push(`/servicios/${encodeURIComponent(String(id))}/reporte` as Href)} />
          <BannerReporteFinal estado={estadoComparativo} onAbrir={() => router.push(`/servicios/${encodeURIComponent(String(id))}/reporte-final` as Href)} />
          <ResumenSolicitud filas={filasDetalle(servicio)} />
          <BotonAccesoChat
            servicioId={String(id)}
            estadoServicio={estadoActual}
            rolDestino="conductor"
          />
          {tieneEvidenciasVisibles(estadoActual) ? (
            <SeccionAvanceLavado
              estadoActual={estadoActual}
              evidencias={evidenciasCliente}
              cargando={cargandoEvidencias}
              error={errorEvidencias}
              onReintentar={() => void recargarEvidencias()}
            />
          ) : null}
          <View style={styles.seguimiento}>
            <Text style={styles.tituloSeguimiento} accessibilityRole="header">
              Seguimiento
            </Text>
            {paso ? <Text style={styles.paso}>{paso}</Text> : null}
            <MapaSeguimientoCliente servicioId={servicio.id} estadoActual={estadoActual} />
            {trazabilidad.datos ? (
              <>
                <LineaDeTiempo linea={construirLineaDeTiempo(trazabilidad.datos.estado, trazabilidad.datos.eventos)} />
                <IndicadorConexion generadoAt={trazabilidad.datos.generadoAt} conexion={conexion} />
              </>
            ) : trazabilidad.cargando ? (
              <ActivityIndicator color={colores.azulMedio} />
            ) : (
              <>
                <Aviso tipo="info" texto="No pudimos cargar el seguimiento. Revisa tu conexión e inténtalo de nuevo" />
                <Boton texto="Reintentar seguimiento" variante="secundario" onPress={() => void trazabilidad.recargar()} />
              </>
            )}
          </View>
          {botones.notaNoEditable ? <Aviso tipo="info" texto={botones.notaNoEditable} /> : null}
          {botones.mostrarEditar ? (
            <View style={styles.boton}>
              <Boton
                texto="Editar reserva"
                icono="pencil-outline"
                onPress={() => router.push(`/servicios/${encodeURIComponent(servicio.id)}/editar` as Href)}
              />
            </View>
          ) : null}
          {botones.mostrarCancelar ? (
            <Boton
              texto="Cancelar servicio"
              variante="secundario"
              icono="close-circle-outline"
              onPress={pedirCancelacion}
            />
          ) : null}
        </>
      ) : null}
      <HojaCancelacion
        visible={hojaAbierta}
        servicioId={String(id)}
        estadoPago={servicio?.estadoPago}
        onCerrar={cerrarHoja}
        onCancelado={alCancelar}
        onNoEncontrado={alNoEncontrado}
        onIniciarDevolucion={iniciarDevolucionDesdeHoja}
      />
      {servicio ? (
        <ModalReintentarPago
          visible={modalReintentarPagoVisible}
          servicioId={servicio.id}
          precio={servicio.precio}
          tipoLavado={servicio.tipoLavado.nombre}
          direccion={servicio.direccion}
          onCerrar={() => setModalReintentarPagoVisible(false)}
          onPagoCompletado={() => void recargarTodo()}
        />
      ) : null}
      {servicio && cotizacionDevolucion ? (
        <ModalSolicitudDevolucion
          visible={modalDevolucionVisible}
          servicioId={servicio.id}
          cotizacion={cotizacionDevolucion}
          radicadoPrevio={radicadoExistente}
          onCerrar={() => {
            setModalDevolucionVisible(false);
            void recargarTodo();
          }}
          onExito={(rad) => {
            setRadicadoExistente(rad);
            setModalDevolucionVisible(false);
            void recargarTodo();
          }}
        />
      ) : null}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centro: { paddingVertical: 32, alignItems: 'center' },
  boton: { marginBottom: 12 },
  seguimiento: { marginBottom: 16 },
  tituloSeguimiento: { ...tipografia.seccion, color: colores.texto },
  paso: { ...tipografia.etiqueta, color: colores.textoSuave, marginTop: 2, marginBottom: 8 },
  cardDevolucion: { marginBottom: 16 },
});
