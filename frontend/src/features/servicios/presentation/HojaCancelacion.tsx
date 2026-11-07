import { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useCotizacionCancelacion } from '../application/useCotizacionCancelacion';
import {
  MSG_COSTO_CAMBIO,
  MSG_NO_ENCONTRADO,
  MSG_SERVICIO_YA_AVANZO,
  textoCosto,
  textoSinCostoHasta,
  textoTiempoRestante,
} from '../domain/cancelacion';
import type { CotizacionDevolucion } from '../domain/devolucion';
import { cancelarServicio, cotizarDevolucion, type ServicioCancelado } from '../infrastructure/servicios.api';
import { ModalSolicitudDevolucion } from './ModalSolicitudDevolucion';

interface Props {
  visible: boolean;
  servicioId: string;
  estadoPago?: string;
  // Cierra la hoja sin cancelar (o después de un aviso). La pantalla recarga el detalle.
  onCerrar: () => void;
  // El servicio quedó cancelado: la pantalla muestra el resultado y vuelve a la lista.
  onCancelado: (servicio: ServicioCancelado) => void;
  // El servicio ya no existe para esta persona (404 igual para ajeno e inexistente).
  onNoEncontrado: () => void;
  // HU42: Abre el formulario de devolución en la pantalla superior para evitar modales anidados en iOS.
  onIniciarDevolucion?: (cotizacion: CotizacionDevolucion) => void;
}

// Hoja de confirmación de la cancelación (HU29 / HU42): cuánto falta, cuánto cuesta cancelar ahora y dos botones.
// «Volver» es el botón preferido; «Sí, cancelar» / «Continuar con la cancelación» es el destructivo.
export function HojaCancelacion({ visible, servicioId, estadoPago, onCerrar, onCancelado, onNoEncontrado, onIniciarDevolucion }: Props) {
  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="slide" onRequestClose={onCerrar}>
      <View style={styles.fondo}>
        <View style={styles.hoja} accessibilityViewIsModal>
          <ContenidoHoja
            servicioId={servicioId}
            estadoPago={estadoPago}
            onCerrar={onCerrar}
            onCancelado={onCancelado}
            onNoEncontrado={onNoEncontrado}
            onIniciarDevolucion={onIniciarDevolucion}
          />
        </View>
      </View>
    </Modal>
  );
}

// Se monta al abrir la hoja (el Modal desmonta su contenido al cerrar): así cotiza al abrir y descarta todo al cerrar.
function ContenidoHoja({ servicioId, estadoPago, onCerrar, onCancelado, onNoEncontrado, onIniciarDevolucion }: Omit<Props, 'visible'>) {
  const { estado, recotizar, manejarErrorCancelar } = useCotizacionCancelacion(servicioId);
  const [cancelando, setCancelando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  // Un doble toque no debe enviar dos cancelaciones (el estado tarda un ciclo en reflejarse).
  const enviando = useRef(false);

  // HU42: si el servicio tenía pago, se cotiza y radica la devolución.
  const [cotizacionDevolucion, setCotizacionDevolucion] = useState<CotizacionDevolucion | null>(null);
  const [modalDevolucionVisible, setModalDevolucionVisible] = useState(false);

  const esPagado = estadoPago === 'pagado';

  const confirmar = async () => {
    if (enviando.current) return;
    if (estado.fase !== 'listo') return;
    enviando.current = true;
    setCancelando(true);
    setErrorEnvio(null);
    try {
      if (esPagado) {
        // HU42: si el servicio está pagado, NO cancelar prematuramente.
        // Abrimos el formulario de devolución para que radique (y cancele atómicamente),
        // o vuelva al servicio intacto si se arrepiente.
        const cotizacion = await cotizarDevolucion(servicioId);
        if (onIniciarDevolucion) {
          onIniciarDevolucion(cotizacion);
        } else {
          setCotizacionDevolucion(cotizacion);
          setModalDevolucionVisible(true);
        }
      } else {
        // HU29: servicio sin pago previo.
        const servicio = await cancelarServicio(servicioId, estado.cotizacion);
        onCancelado(servicio);
      }
    } catch (error) {
      if (manejarErrorCancelar(error) === 'otro') setErrorEnvio(mensajeDeError(error));
    } finally {
      enviando.current = false;
      setCancelando(false);
    }
  };

  // El cliente cerró o presionó "Volver al servicio" en el modal de devolución.
  // El servicio NO se canceló y sigue activo en el detalle.
  const cerrarModalDevolucion = () => {
    setModalDevolucionVisible(false);
    onCerrar();
  };

  // La devolución fue radicada exitosamente (y cancelada atómicamente por el backend).
  // Cerramos la hoja y notificamos a la pantalla de detalle para que recargue el servicio.
  const onDevolucionRadicada = () => {
    setModalDevolucionVisible(false);
    onCerrar();
  };

  if (estado.fase === 'cargando') {
    return (
      <View style={styles.centro} accessibilityLiveRegion="polite">
        <ActivityIndicator size="large" color={colores.azulMedio} />
        <Text style={styles.cuerpo}>Calculando el costo de cancelar…</Text>
      </View>
    );
  }

  if (estado.fase === 'error') {
    return (
      <View>
        <Text style={styles.titulo} accessibilityRole="header">
          ¿Cancelar el servicio?
        </Text>
        <Aviso texto={estado.sinConexion ? 'Sin conexión. Revisa tu internet e inténtalo de nuevo' : 'No pudimos calcular el costo de cancelar'} />
        <View style={styles.boton}>
          <Boton texto="Reintentar" onPress={recotizar} />
        </View>
        <Boton texto="Cerrar" variante="secundario" onPress={onCerrar} />
      </View>
    );
  }

  if (estado.fase === 'cerrado') {
    const noEncontrado = estado.motivo === 'noEncontrado';
    return (
      <View>
        <Aviso texto={noEncontrado ? MSG_NO_ENCONTRADO : MSG_SERVICIO_YA_AVANZO} />
        <Boton texto="Entendido" onPress={noEncontrado ? onNoEncontrado : onCerrar} />
      </View>
    );
  }

  const { cotizacion, avisoCambio } = estado;
  const sinCostoHasta = textoSinCostoHasta(cotizacion);
  const esTardia = cotizacion.minutosRestantes !== undefined && cotizacion.minutosRestantes <= 120;

  return (
    <>
      <View>
        <Text style={styles.titulo} accessibilityRole="header">
          ¿Cancelar el servicio?
        </Text>
        {avisoCambio ? <Aviso tipo="info" texto={MSG_COSTO_CAMBIO} /> : null}
        {errorEnvio ? <Aviso texto={errorEnvio} /> : null}
        <Text style={styles.cuerpo}>{textoTiempoRestante(cotizacion)}</Text>

        {esPagado ? (
          esTardia ? (
            <View style={{ marginVertical: 8 }}>
              <Aviso
                tipo="error"
                texto="Cancelación tardía (≤ 2 horas antes): Se aplicará una penalización del 15% sobre el valor abonado. El dinero restante será devuelto a tu cuenta bancaria."
              />
              <Text style={[styles.costo, styles.costoConCobro, { marginTop: 6 }]}>
                Aplica penalización del 15%
              </Text>
            </View>
          ) : (
            <View style={{ marginVertical: 8 }}>
              <Aviso
                tipo="info"
                texto="Cancelación a tiempo (> 2 horas antes): Tienes derecho a la devolución del 100% del dinero pagado a tu cuenta bancaria."
              />
              <Text style={[styles.costo, { marginTop: 6, color: colores.exito }]}>
                Devolución del 100% sin costo
              </Text>
            </View>
          )
        ) : (
          <>
            <Text style={[styles.costo, cotizacion.aplicaCobro && styles.costoConCobro]}>
              {textoCosto(cotizacion)}
            </Text>
            {sinCostoHasta ? <Text style={styles.ayuda}>{sinCostoHasta}</Text> : null}
          </>
        )}

        <View style={styles.botones}>
          <Boton texto="Volver" onPress={onCerrar} deshabilitado={cancelando} />
          <Pressable
            onPress={() => void confirmar()}
            disabled={cancelando}
            accessibilityRole="button"
            accessibilityState={{ disabled: cancelando, busy: cancelando }}
            style={({ pressed }) => [styles.destructivo, cancelando && styles.inactivo, pressed && styles.presionado]}
          >
            {cancelando ? (
              <ActivityIndicator color={colores.error} />
            ) : (
              <Text style={styles.textoDestructivo}>
                {errorEnvio
                  ? 'Reintentar cancelación'
                  : esPagado
                  ? 'Continuar con la cancelación'
                  : 'Sí, cancelar'}
              </Text>
            )}
          </Pressable>
        </View>
      </View>

      {/* HU42: Modal de solicitud de devolución (fallback si no se maneja en el padre) */}
      {!onIniciarDevolucion && cotizacionDevolucion ? (
        <ModalSolicitudDevolucion
          visible={modalDevolucionVisible}
          servicioId={servicioId}
          cotizacion={cotizacionDevolucion}
          onCerrar={cerrarModalDevolucion}
          onExito={onDevolucionRadicada}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(13, 27, 42, 0.45)' },
  hoja: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: radio.tarjeta,
    borderTopRightRadius: radio.tarjeta,
    padding: 24,
    paddingBottom: 32,
  },
  centro: { paddingVertical: 24, alignItems: 'center', gap: 12 },
  titulo: { ...tipografia.seccion, color: colores.texto, marginBottom: 12 },
  cuerpo: { ...tipografia.cuerpo, color: colores.texto, marginBottom: 8 },
  costo: { ...tipografia.cuerpoFuerte, color: colores.texto, marginBottom: 4 },
  costoConCobro: { color: colores.error },
  ayuda: { ...tipografia.detalle, color: colores.textoSuave, marginBottom: 4 },
  boton: { marginBottom: 12 },
  botones: { marginTop: 20, gap: 12 },
  destructivo: {
    minHeight: 54,
    borderRadius: radio.boton,
    borderWidth: 1.5,
    borderColor: colores.error,
    backgroundColor: colores.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoDestructivo: { ...tipografia.cuerpoFuerte, color: colores.error },
  inactivo: { opacity: 0.5 },
  presionado: { opacity: 0.85 },
});
