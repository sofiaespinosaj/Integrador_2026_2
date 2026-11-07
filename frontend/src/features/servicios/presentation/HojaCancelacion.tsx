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
  // Cierra la hoja sin cancelar (o después de un aviso). La pantalla recarga el detalle.
  onCerrar: () => void;
  // El servicio quedó cancelado: la pantalla muestra el resultado y vuelve a la lista.
  onCancelado: (servicio: ServicioCancelado) => void;
  // El servicio ya no existe para esta persona (404 igual para ajeno e inexistente).
  onNoEncontrado: () => void;
}

// Hoja de confirmación de la cancelación (HU29): cuánto falta, cuánto cuesta cancelar ahora y dos botones. «Volver» es el
// botón preferido; «Sí, cancelar» es el destructivo y nunca el predeterminado. El costo y el tiempo vienen de la cotización
// del backend (su reloj); la app envía de vuelta lo que la persona vio, y si cambió, el backend responde 409 y se muestra
// la cotización nueva para confirmar de nuevo.
export function HojaCancelacion({ visible, servicioId, onCerrar, onCancelado, onNoEncontrado }: Props) {
  return (
    <Modal visible={visible} transparent statusBarTranslucent animationType="slide" onRequestClose={onCerrar}>
      <View style={styles.fondo}>
        <View style={styles.hoja} accessibilityViewIsModal>
          <ContenidoHoja servicioId={servicioId} onCerrar={onCerrar} onCancelado={onCancelado} onNoEncontrado={onNoEncontrado} />
        </View>
      </View>
    </Modal>
  );
}

// Se monta al abrir la hoja (el Modal desmonta su contenido al cerrar): así cotiza al abrir y descarta todo al cerrar.
function ContenidoHoja({ servicioId, onCerrar, onCancelado, onNoEncontrado }: Omit<Props, 'visible'>) {
  const { estado, recotizar, manejarErrorCancelar } = useCotizacionCancelacion(servicioId);
  const [cancelando, setCancelando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  // Un doble toque no debe enviar dos cancelaciones (el estado tarda un ciclo en reflejarse).
  const enviando = useRef(false);

  // HU42: si el servicio tenía pago, tras cancelar se abre el modal de devolución.
  const [cotizacionDevolucion, setCotizacionDevolucion] = useState<CotizacionDevolucion | null>(null);
  const [modalDevolucionVisible, setModalDevolucionVisible] = useState(false);
  const [servicioCancelado, setServicioCancelado] = useState<ServicioCancelado | null>(null);

  const confirmar = async () => {
    if (enviando.current) return;
    if (estado.fase !== 'listo') return;
    enviando.current = true;
    setCancelando(true);
    setErrorEnvio(null);
    try {
      // 200 también si ya estaba cancelado (reintento seguro): se trata como éxito.
      const servicio = await cancelarServicio(servicioId, estado.cotizacion);
      setServicioCancelado(servicio);

      // HU42: si el servicio tenía pago confirmado, ofrecer solicitud de devolución.
      if (servicio.estadoPago === 'pagado') {
        try {
          const cotizacion = await cotizarDevolucion(servicioId);
          setCotizacionDevolucion(cotizacion);
          setModalDevolucionVisible(true);
          // No llamamos onCancelado todavía; el modal de devolución lo hará al cerrarse.
        } catch {
          // Si falla la cotización de devolución, igual notificamos la cancelación exitosa.
          onCancelado(servicio);
        }
      } else {
        onCancelado(servicio);
      }
    } catch (error) {
      if (manejarErrorCancelar(error) === 'otro') setErrorEnvio(mensajeDeError(error));
    } finally {
      enviando.current = false;
      setCancelando(false);
    }
  };

  // El modal de devolución se cerró (ya sea con radicado o sin él).
  const cerrarModalDevolucion = () => {
    setModalDevolucionVisible(false);
    if (servicioCancelado) onCancelado(servicioCancelado);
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

  return (
    <>
      <View>
        <Text style={styles.titulo} accessibilityRole="header">
          ¿Cancelar el servicio?
        </Text>
        {avisoCambio ? <Aviso tipo="info" texto={MSG_COSTO_CAMBIO} /> : null}
        {errorEnvio ? <Aviso texto={errorEnvio} /> : null}
        <Text style={styles.cuerpo}>{textoTiempoRestante(cotizacion)}</Text>
        <Text style={[styles.costo, cotizacion.aplicaCobro && styles.costoConCobro]}>{textoCosto(cotizacion)}</Text>
        {sinCostoHasta ? <Text style={styles.ayuda}>{sinCostoHasta}</Text> : null}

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
              <Text style={styles.textoDestructivo}>{errorEnvio ? 'Reintentar cancelación' : 'Sí, cancelar'}</Text>
            )}
          </Pressable>
        </View>
      </View>

      {/* HU42: Modal de solicitud de devolución (se abre tras cancelación de servicio pagado) */}
      {cotizacionDevolucion ? (
        <ModalSolicitudDevolucion
          visible={modalDevolucionVisible}
          servicioId={servicioId}
          cotizacion={cotizacionDevolucion}
          onCerrar={cerrarModalDevolucion}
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
