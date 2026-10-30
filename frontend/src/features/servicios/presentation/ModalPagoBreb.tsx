import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Boton } from '@/core/ui/Boton';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { DetallePagoIniciado } from '../domain/pagos';

interface Props {
  visible: boolean;
  pago: DetallePagoIniciado | null;
  verificando?: boolean;
  onVerificarPago: () => void;
  onCerrar: () => void;
}

export interface ContenidoPagoBrebProps {
  pago: DetallePagoIniciado | null;
  verificando?: boolean;
  onVerificarPago: () => void;
  onCerrar: () => void;
}

export function ContenidoPagoBreb({
  pago,
  verificando,
  onVerificarPago,
  onCerrar,
}: ContenidoPagoBrebProps) {
  const [copiado, setCopiado] = useState(false);

  if (!pago || pago.metodo !== 'breb') return null;

  // Solo dice «Copiado» si de verdad quedó en el portapapeles.
  const copiarLlave = async () => {
    if (!pago.key) return;
    try {
      await Clipboard.setStringAsync(pago.key);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      setCopiado(false);
    }
  };

  return (
    <View style={styles.tarjetaModal}>
      <View style={styles.encabezado}>
        <View style={styles.iconoTitulo}>
          <MaterialCommunityIcons name="qrcode-scan" size={28} color={colores.azul} />
          <Text style={styles.titulo}>Pago con Bre-B</Text>
        </View>
        <Pressable onPress={onCerrar} hitSlop={12} accessibilityLabel="Cerrar modal">
          <MaterialCommunityIcons name="close" size={24} color={colores.textoSuave} />
        </Pressable>
      </View>

      <Text style={styles.instrucciones}>
        Escanea el código QR desde tu app bancaria o copia la llave dinámica de cobro:
      </Text>

      {/* Imagen QR */}
      <View style={styles.contenedorQr}>
        {pago.base64Qr ? (
          <Image
            source={{
              uri: pago.base64Qr.startsWith('data:')
                ? pago.base64Qr
                : `data:image/png;base64,${pago.base64Qr}`,
            }}
            style={styles.imagenQr}
            resizeMode="contain"
            accessibilityLabel="Código QR para pago Bre-B"
          />
        ) : (
          <View style={styles.placeholderQr}>
            <ActivityIndicator size="large" color={colores.azul} />
          </View>
        )}
      </View>

      {/* Llave dinámica copiable */}
      {pago.key ? (
        <View style={styles.cajaLlave}>
          <View style={styles.textosLlave}>
            <Text style={styles.etiquetaLlave}>Llave dinámica Bre-B:</Text>
            <Text style={styles.valorLlave} numberOfLines={1} selectable>
              {pago.key}
            </Text>
          </View>
          <Pressable
            onPress={() => void copiarLlave()}
            accessibilityRole="button"
            accessibilityLabel="Copiar llave Bre-B"
            style={({ pressed }) => [
              styles.botonCopiar,
              copiado && styles.botonCopiado,
              pressed && styles.presionado,
            ]}
          >
            <MaterialCommunityIcons
              name={copiado ? 'check' : 'content-copy'}
              size={18}
              color={copiado ? '#059669' : colores.azul}
            />
            <Text style={[styles.textoCopiar, copiado && styles.textoCopiado]}>
              {copiado ? 'Copiado' : 'Copiar'}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.avisoExpiracion}>
        <MaterialCommunityIcons name="clock-outline" size={16} color={colores.textoSuave} />
        <Text style={styles.textoExpiracion}>
          Esta transacción es válida por 15 minutos.
        </Text>
      </View>

      {/* Botones de acción */}
      <View style={styles.acciones}>
        <Boton
          texto="Ya realicé la transferencia"
          onPress={onVerificarPago}
          cargando={verificando}
        />
        <Pressable onPress={onCerrar} style={styles.botonDespues}>
          <Text style={styles.textoDespues}>Pagar más tarde</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ModalPagoBreb({
  visible,
  pago,
  verificando,
  onVerificarPago,
  onCerrar,
}: Props) {
  if (!pago || pago.metodo !== 'breb') return null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onCerrar}>
      <View style={styles.overlay}>
        <ContenidoPagoBreb
          pago={pago}
          verificando={verificando}
          onVerificarPago={onVerificarPago}
          onCerrar={onCerrar}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  tarjetaModal: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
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
    ...tipografia.seccion,
    color: colores.texto,
  },
  instrucciones: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
    marginBottom: 16,
    lineHeight: 20,
  },
  contenedorQr: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  imagenQr: {
    width: 220,
    height: 220,
    borderRadius: 12,
  },
  placeholderQr: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
  },
  cajaLlave: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 12,
    padding: 12,
    marginTop: 12,
  },
  textosLlave: {
    flex: 1,
    marginRight: 8,
  },
  etiquetaLlave: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    marginBottom: 2,
  },
  valorLlave: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
  },
  botonCopiar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colores.espuma,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  botonCopiado: {
    backgroundColor: '#ECFDF5',
  },
  textoCopiar: {
    ...tipografia.ayuda,
    color: colores.azul,
    fontWeight: '700',
  },
  textoCopiado: {
    color: '#059669',
  },
  avisoExpiracion: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    marginBottom: 16,
  },
  textoExpiracion: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
  },
  acciones: {
    gap: 10,
  },
  botonDespues: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  textoDespues: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
  },
  presionado: {
    opacity: 0.8,
  },
});
