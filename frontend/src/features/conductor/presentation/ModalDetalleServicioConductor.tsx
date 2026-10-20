import React from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores } from '@/core/ui/tema';
import type { ServicioActivoConductorDetalle } from '@/features/didit/infrastructure/didit-licencia-api';

interface ModalDetalleServicioConductorProps {
  visible: boolean;
  servicio: ServicioActivoConductorDetalle | null;
  onCerrar: () => void;
}

// Modal informativo de solo lectura (la lógica operativa se migró a PantallaDetalleServicioConductor en Mis Servicios)
export function ModalDetalleServicioConductor({
  visible,
  servicio,
  onCerrar,
}: ModalDetalleServicioConductorProps) {
  if (!visible || !servicio) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCerrar}>
      <View style={styles.overlay}>
        <View style={styles.modalContenedor}>
          <View style={styles.encabezado}>
            <Text style={styles.tituloModal}>Información del Servicio</Text>
            <TouchableOpacity onPress={onCerrar} activeOpacity={0.7}>
              <MaterialCommunityIcons name="close" size={22} color={colores.textoSuave} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.scroll}>
            <Text style={styles.descripcion}>
              Para gestionar la ruta, registrar llegada, subir evidencias o finalizar el lavado, dirígete a la pestaña &quot;Mis Servicios&quot; o pulsa la tarjeta del servicio.
            </Text>
          </ScrollView>

          <TouchableOpacity style={styles.botonEntendido} onPress={onCerrar} activeOpacity={0.85}>
            <Text style={styles.textoBotonEntendido}>Entendido</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalContenedor: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '80%',
  },
  encabezado: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  tituloModal: {
    fontSize: 16,
    fontWeight: '800',
    color: colores.texto,
  },
  scroll: {
    marginBottom: 16,
  },
  descripcion: {
    fontSize: 14,
    color: colores.textoSuave,
    lineHeight: 20,
  },
  botonEntendido: {
    backgroundColor: colores.azul,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  textoBotonEntendido: {
    fontSize: 14,
    fontWeight: '700',
    color: colores.blanco,
  },
});
