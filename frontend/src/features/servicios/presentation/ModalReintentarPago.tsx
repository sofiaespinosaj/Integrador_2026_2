import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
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
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import { formatearCop } from '../domain/precio';
import type {
  BancoPSE,
  DatosPagadorPSE,
  DetallePagoIniciado,
  SubMetodoVirtual,
} from '../domain/pagos';
import { validarDatosPagadorPSE } from '../domain/pagos';
import {
  consultarEstadoPago,
  getBancosPSE,
  reintentarPago,
} from '../infrastructure/pagos.api';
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
  const [cargandoBancos, setCargandoBancos] = useState(false);
  const [bancoSeleccionado, setBancoSeleccionado] = useState('');
  const [procesando, setProcesando] = useState(false);

  // Datos Bre-B modal interactivo
  const [pagoBrebIniciado, setPagoBrebIniciado] = useState<DetallePagoIniciado | null>(null);
  const [verificandoBreb, setVerificandoBreb] = useState(false);

  const cerrarModal = () => {
    setPagoBrebIniciado(null);
    setVerificandoBreb(false);
    setProcesando(false);
    onCerrar();
  };

  // Datos pagador PSE con inicialización perezosa a partir del usuario actual
  const [datosPagadorPse, setDatosPagadorPse] = useState<DatosPagadorPSE>(() => {
    const nombreCompleto = [user?.names, user?.lastNames]
      .map((p) => (p || '').trim())
      .filter(Boolean)
      .join(' ');

    return {
      personType: 'person',
      documentType: 'CedulaDeCiudadania',
      documentNumber: user?.documentNumber || '',
      fullname: nombreCompleto || 'Cliente Lavacarti',
      email: user?.email || '',
      phone: (user as { telefono?: string } | null)?.telefono || '',
      address: direccion || 'Calle 10 # 20-30',
      bank: '',
    };
  });

  const handleCambioBanco = (codigo: string) => {
    setBancoSeleccionado(codigo);
    setDatosPagadorPse((prev) => ({ ...prev, bank: codigo }));
  };

  // Cargar bancos si se abre el modal y no se han cargado previamente
  useEffect(() => {
    if (!visible || bancos.length > 0) return;

    let cancelado = false;
    const fetchBancos = async () => {
      try {
        const lista = await getBancosPSE();
        if (!cancelado) setBancos(lista);
      } catch {
        // Fallback silencioso
      } finally {
        if (!cancelado) setCargandoBancos(false);
      }
    };

    void fetchBancos();

    return () => {
      cancelado = true;
    };
  }, [visible, bancos.length]);

  const handlePagar = async () => {
    if (subMetodo === 'pse') {
      const validacion = validarDatosPagadorPSE({
        ...datosPagadorPse,
        bank: bancoSeleccionado,
      });
      if (!validacion.valido) {
        Alert.alert('Datos requeridos', validacion.error || 'Verifica los datos del pagador.');
        return;
      }
    }

    setProcesando(true);
    try {
      const res = await reintentarPago(servicioId, {
        metodoPago: subMetodo,
        ...(subMetodo === 'pse'
          ? {
              bancoCodigo: bancoSeleccionado,
              personType: datosPagadorPse.personType,
              tipoCliente: datosPagadorPse.personType === 'company' ? '1' : '0',
              documentType: datosPagadorPse.documentType,
              numeroDocumento: datosPagadorPse.documentNumber.trim(),
              fullname: datosPagadorPse.fullname.trim(),
              email: datosPagadorPse.email.trim(),
              telefono: datosPagadorPse.phone.trim(),
              address: datosPagadorPse.address.trim(),
            }
          : {
              numeroDocumento: datosPagadorPse.documentNumber?.trim(),
              nombres: user?.names || '',
              apellidos: user?.lastNames || '',
              email: (datosPagadorPse.email || user?.email || '').trim(),
              telefono: (datosPagadorPse.phone || '').trim(),
            }),
      });

      if (subMetodo === 'pse' && res.pseURL) {
        // Abrir Safari con WebBrowser.openAuthSessionAsync
        try {
          await WebBrowser.openAuthSessionAsync(
            res.pseURL,
            'lavavirtual://pago-completado',
          );
        } catch {
          // Si el usuario canceló manualmente
        }

        // Sondeo inteligente de verificación (hasta 3 intentos)
        let estadoFinal = 'pendiente';
        for (let i = 0; i < 3; i++) {
          try {
            const consulta = await consultarEstadoPago(servicioId);
            estadoFinal = consulta.estadoPago;
            if (consulta.estadoPago === 'pagado' || consulta.estadoPago === 'fallido') {
              break;
            }
          } catch {
            // Reintento
          }
          if (i < 2) {
            await new Promise((r) => setTimeout(r, 2000));
          }
        }

        if (estadoFinal === 'pagado') {
          Alert.alert('¡Pago Aprobado!', 'Tu pago ha sido confirmado exitosamente.');
          onCerrar();
          onPagoCompletado();
        } else if (estadoFinal === 'fallido') {
          Alert.alert('Pago No Completado', 'La transacción fue rechazada por tu entidad bancaria.');
        } else {
          Alert.alert('Pago en Proceso', 'Tu transacción está en proceso de verificación por la red bancaria.');
          onCerrar();
          onPagoCompletado();
        }
      } else if (subMetodo === 'breb') {
        setPagoBrebIniciado({
          estado: 'pendiente',
          metodo: 'breb',
          key: res.key || '',
          base64Qr: res.base64Qr || '',
          expirationDate: res.expirationDate || '',
          transactionId: res.transactionId || '',
        });
      }
    } catch (err) {
      Alert.alert('Error al iniciar pago', (err as Error).message || 'No se pudo contactar a la pasarela');
    } finally {
      setProcesando(false);
    }
  };

  const verificarBrebYTerminar = async () => {
    setVerificandoBreb(true);
    try {
      const consulta = await consultarEstadoPago(servicioId);
      if (consulta.estadoPago === 'pagado') {
        Alert.alert('¡Pago Aprobado!', 'Tu pago con Bre-B ha sido validado exitosamente.');
        setPagoBrebIniciado(null);
        onCerrar();
        onPagoCompletado();
      } else {
        Alert.alert('Pago Pendiente', 'Aún no detectamos la confirmación del pago. Por favor intenta en unos segundos.');
      }
    } catch {
      Alert.alert('Error', 'No pudimos verificar el pago en este momento.');
    } finally {
      setVerificandoBreb(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={cerrarModal}>
      <View style={pagoBrebIniciado ? styles.overlayCentrado : styles.overlay}>
        {pagoBrebIniciado ? (
          <ContenidoPagoBreb
            pago={pagoBrebIniciado}
            verificando={verificandoBreb}
            onVerificarPago={verificarBrebYTerminar}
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
                bancoSeleccionado={bancoSeleccionado}
                onCambioBanco={handleCambioBanco}
                cargandoBancos={cargandoBancos}
                datosPagadorPse={datosPagadorPse}
                onCambioDatosPagadorPse={setDatosPagadorPse}
              />
            </ScrollView>

            <View style={styles.pie}>
              <Boton
                texto={procesando ? 'Conectando con pasarela...' : 'Ir a pagar'}
                cargando={procesando}
                onPress={handlePagar}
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
