import React from 'react';
import { Modal, StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { Boton } from '@/core/ui/Boton';

interface ModalProximamenteProps {
  visible: boolean;
  titulo?: string;
  descripcion?: string;
  onCerrar: () => void;
}

export function ModalProximamente({
  visible,
  titulo = 'Próximamente',
  descripcion = 'Esta funcionalidad se implementará próximamente.',
  onCerrar,
}: ModalProximamenteProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCerrar}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onCerrar}>
        <View style={styles.contenedorModal} onStartShouldSetResponder={() => true}>
          <View style={styles.iconoCirculo}>
            <MaterialCommunityIcons name="clock-fast" size={36} color={colores.azul} />
          </View>
          <Text style={styles.titulo}>{titulo}</Text>
          <Text style={styles.descripcion}>{descripcion}</Text>
          <View style={styles.botonContenedor}>
            <Boton texto="Entendido" onPress={onCerrar} />
          </View>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(13, 27, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  contenedorModal: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 24,
    alignItems: 'center',
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.15,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  iconoCirculo: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  titulo: {
    ...tipografia.seccion,
    color: colores.texto,
    textAlign: 'center',
    marginBottom: 8,
  },
  descripcion: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 20,
  },
  botonContenedor: {
    width: '100%',
  },
});
