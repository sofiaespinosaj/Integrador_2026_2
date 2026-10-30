import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import { sondearEstadoPago } from '../application/sondeoPago';
import { formatearCop } from '../domain/precio';
import type {
  BancoPSE,
  DatosPagadorPSE,
  DetallePagoIniciado,
  SubMetodoVirtual,
} from '../domain/pagos';
import { datosPagadorIniciales, datosPagoReq, validarDatosPagadorPSE } from '../domain/pagos';
import {
  consultarEstadoPago,
  getBancosPSE,
  reintentarPago,
} from '../infrastructure/pagos.api';
import { abrirPasarelaPSE } from '../infrastructure/pasarela';
import { SelectorMetodoPago } from './SelectorMetodoPago';
import { ContenidoPagoBreb } from './ModalPagoBreb';

interface Props {
  visible: boolean;
  servicioId: string;
  precio: number;
  tipoLavado: string;
  direccion?: string;
  onCerrar: () => void;
  onPagoCompletado: () => void;
}

// HU21: reintentar el pago de un servicio pendiente o fallido (mismo servicio, intento nuevo en Megapagos).
export function ModalReintentarPago({
  visible,
  servicioId,
  precio,
  tipoLavado,
  direccion = '',
  onCerrar,
  onPagoCompletado,
}: Props) {
  const { user } = useAuth();
  const [subMetodo, setSubMetodo] = useState<SubMetodoVirtual>('pse');
  const [bancos, setBancos] = useState<BancoPSE[]>([]);
  const [errorBancos, setErrorBancos] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [pagoBrebIniciado, setPagoBrebIniciado] = useState<DetallePagoIniciado | null>(null);
  const [verificandoBreb, setVerificandoBreb] = useState(false);
  // Prellenado con el perfil; lo que falte lo completa la persona (nunca se inventa).
  const [datosPagadorPse, setDatosPagadorPse] = useState<DatosPagadorPSE>(() =>
    datosPagadorIniciales(user, direccion),
  );

  const cerrarModal = () => {
    setPagoBrebIniciado(null);
    setVerificandoBreb(false);
    setProcesando(false);
    onCerrar();
  };

  // Los bancos se piden al abrir el modal; tras un error, «reintentar» limpia el error y se vuelven a pedir.
  const cargandoBancos = visible && bancos.length === 0 && !errorBancos;
  useEffect(() => {
    if (!visible || bancos.length > 0 || errorBancos) return;
    let cancelado = false;
    getBancosPSE()
      .then((lista) => {
        if (cancelado) return;
        // Una lista vacía no deja pagar con PSE: se trata como error para ofrecer reintentar.
        if (lista.length === 0) setErrorBancos(true);
        else setBancos(lista);
      })
      .catch(() => {
        if (!cancelado) setErrorBancos(true);
      });
    return () => {
      cancelado = true;
    };
  }, [visible, bancos.length, errorBancos]);

  const avisarResultado = (estado: string | null) => {
    if (estado === 'pagado') {
      Alert.alert('¡Pago aprobado!', 'Tu servicio quedó confirmado. Estamos buscando conductor.');
    } else if (estado === 'fallido') {
      Alert.alert('Pago no aprobado', 'La transacción fue rechazada por tu entidad bancaria. Puedes intentarlo de nuevo.');
    } else {
      Alert.alert('Pago en verificación', 'Tu banco aún no confirma el pago. Te mostraremos el resultado en el servicio.');
    }
  };

  const handlePagar = async () => {
    if (subMetodo === 'pse') {
      const validacion = validarDatosPagadorPSE(datosPagadorPse);
      if (!validacion.valido) {
        Alert.alert('Datos requeridos', validacion.error ?? 'Verifica los datos del pagador.');
        return;
      }
    }

    setProcesando(true);
    try {
      const res = await reintentarPago(servicioId, datosPagoReq(subMetodo, datosPagadorPse));

      if (res.estadoPago === 'pagado') {
        avisarResultado('pagado');
        cerrarModal();
        onPagoCompletado();
        return;
      }

      if (res.metodoPago === 'breb') {
        setPagoBrebIniciado({
          estado: 'pendiente',
          metodo: 'breb',
          key: res.key ?? '',
          base64Qr: res.base64Qr ?? '',
          expirationDate: res.expirationDate ?? '',
          transactionId: res.transactionId ?? '',
        });
        return;
      }

      if (res.pseURL) await abrirPasarelaPSE(res.pseURL);
      const estado = await sondearEstadoPago(() => consultarEstadoPago(servicioId));
      avisarResultado(estado);
      if (estado !== 'fallido') {
        cerrarModal();
        onPagoCompletado();
      }
    } catch (err) {
      Alert.alert('No pudimos iniciar el pago', mensajeDeError(err));
    } finally {
      setProcesando(false);
    }
  };

  const verificarBrebYTerminar = async () => {
    setVerificandoBreb(true);
    const estado = await sondearEstadoPago(() => consultarEstadoPago(servicioId), { intentos: 1 });
    setVerificandoBreb(false);
    if (estado === 'pagado') {
      avisarResultado('pagado');
      cerrarModal();
      onPagoCompletado();
    } else {
      Alert.alert('Pago pendiente', 'Aún no detectamos la transferencia. Intenta de nuevo en unos segundos.');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={cerrarModal}>
      <View style={pagoBrebIniciado ? styles.overlayCentrado : styles.overlay}>
        {pagoBrebIniciado ? (
          <ContenidoPagoBreb
            pago={pagoBrebIniciado}
            verificando={verificandoBreb}
            onVerificarPago={() => void verificarBrebYTerminar()}
            onCerrar={() => {
              cerrarModal();
              onPagoCompletado();
            }}
          />
        ) : (
          <View style={styles.tarjetaModal}>
            <View style={styles.encabezado}>
              <View style={styles.iconoTitulo}>
                <MaterialCommunityIcons name="credit-card-outline" size={26} color={colores.azul} />
                <Text style={styles.titulo}>Completar Pago</Text>
              </View>
              <Pressable onPress={cerrarModal} hitSlop={12} accessibilityLabel="Cerrar modal">
                <MaterialCommunityIcons name="close" size={24} color={colores.textoSuave} />
              </Pressable>
            </View>

            <View style={styles.resumenPrecio}>
              <Text style={styles.resumenTipo}>{tipoLavado}</Text>
              <Text style={styles.resumenMonto}>{formatearCop(precio)}</Text>
            </View>

            <ScrollView style={styles.cuerpoScroll} showsVerticalScrollIndicator={false}>
              <SelectorMetodoPago
                subMetodo={subMetodo}
                onCambioSubMetodo={setSubMetodo}
                bancos={bancos}
                cargandoBancos={cargandoBancos}
                errorBancos={errorBancos}
                onReintentarBancos={() => setErrorBancos(false)}
                datosPagadorPse={datosPagadorPse}
                onCambioDatosPagadorPse={setDatosPagadorPse}
              />
            </ScrollView>

            <View style={styles.pie}>
              <Boton
                texto={procesando ? 'Conectando con pasarela...' : 'Ir a pagar'}
                cargando={procesando}
                onPress={() => void handlePagar()}
              />
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  overlayCentrado: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  tarjetaModal: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: radio.tarjeta,
    borderTopRightRadius: radio.tarjeta,
    paddingTop: 20,
    paddingHorizontal: 20,
    paddingBottom: 28,
    maxHeight: '90%',
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  iconoTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  titulo: {
    ...tipografia.cuerpoFuerte,
    fontSize: 18,
    color: colores.texto,
  },
  resumenPrecio: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colores.espuma,
    padding: 12,
    borderRadius: radio.campo,
    marginBottom: 16,
  },
  resumenTipo: {
    ...tipografia.cuerpo,
    fontSize: 14,
    color: colores.texto,
  },
  resumenMonto: {
    ...tipografia.cuerpoFuerte,
    fontSize: 18,
    color: colores.azul,
  },
  cuerpoScroll: {
    marginBottom: 12,
  },
  pie: {
    marginTop: 8,
  },
});
