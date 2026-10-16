import React from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio } from '@/core/ui/tema';

interface ModalPreviewEvidenciaProps {
  visible: boolean;
  fotoUri: string | null;
  subiendo?: boolean;
  placaVehiculo?: string;
  onRepetir: () => void;
  onConfirmar: () => void;
  onCerrar: () => void;
}

export function ModalPreviewEvidencia({
  visible,
  fotoUri,
  subiendo = false,
  placaVehiculo,
  onRepetir,
  onConfirmar,
  onCerrar,
}: ModalPreviewEvidenciaProps) {
  if (!visible || !fotoUri) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={subiendo ? undefined : onCerrar}>
      <View style={styles.overlay}>
        <View style={styles.modalContenedor}>
          {/* Barra superior de acento */}
          <View style={styles.barraAcento} />

          {/* Encabezado */}
          <View style={styles.encabezado}>
            <View style={styles.filaTitulo}>
              <View style={styles.iconoEncabezado}>
                <MaterialCommunityIcons name="camera-outline" size={22} color={colores.azul} />
              </View>


              <View>
                <Text style={styles.tituloModal}>Verificación de Evidencia</Text>
                <Text style={styles.subtituloModal}>
                  {placaVehiculo ? `Vehículo placa ${placaVehiculo}` : 'Llegada al lavadero'}
                </Text>
              </View>
            </View>

            {!subiendo ? (
              <TouchableOpacity style={styles.botonCerrar} onPress={onCerrar} activeOpacity={0.7}>
                <MaterialCommunityIcons name="close" size={20} color={colores.textoSuave} />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContenido} bounces={false}>
            {/* Contenedor de la fotografía en alta resolución */}
            <View style={styles.marcoImagen}>
              <Image
                source={{ uri: fotoUri }}
                style={styles.imagenEvidencia}
                contentFit="cover"
                transition={200}
              />
              <View style={styles.badgeFotoOk}>
                <MaterialCommunityIcons name="shield-check" size={14} color="#059669" />
                <Text style={styles.textoBadgeFotoOk}>Captura lista</Text>
              </View>
            </View>

            {/* Guía de verificación humana para el conductor */}
            <View style={styles.tarjetaGuia}>
              <Text style={styles.tituloGuia}>Puntos de verificación de calidad:</Text>

              <View style={styles.itemGuia}>
                <MaterialCommunityIcons name="check-circle" size={16} color="#059669" />
                <Text style={styles.textoGuia}>Placa del vehículo visible y nítida.</Text>
              </View>

              <View style={styles.itemGuia}>
                <MaterialCommunityIcons name="check-circle" size={16} color="#059669" />
                <Text style={styles.textoGuia}>Estado de la carrocería en las instalaciones del lavadero.</Text>
              </View>

              <View style={styles.itemGuia}>
                <MaterialCommunityIcons name="check-circle" size={16} color="#059669" />
                <Text style={styles.textoGuia}>Buena iluminación y sin reflejos que impidan la vista.</Text>
              </View>
            </View>
          </ScrollView>

          {/* Acciones inferiores de verificación */}
          <View style={styles.pieAcciones}>
            {/* Botón: Repetir foto */}
            <TouchableOpacity
              style={[styles.botonRepetir, subiendo && styles.botonDeshabilitado]}
              onPress={onRepetir}
              disabled={subiendo}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons name="camera-retake-outline" size={19} color={colores.texto} />
              <Text style={styles.textoBotonRepetir}>Repetir foto</Text>
            </TouchableOpacity>

            {/* Botón: Confirmar y subir evidencia */}
            <TouchableOpacity
              style={[styles.botonConfirmar, subiendo && styles.botonConfirmarCargando]}
              onPress={onConfirmar}
              disabled={subiendo}
              activeOpacity={0.85}
            >
              {subiendo ? (
                <View style={styles.filaCargando}>
                  <ActivityIndicator size="small" color={colores.blanco} />
                  <Text style={styles.textoBotonConfirmar}>Subiendo evidencia...</Text>
                </View>
              ) : (
                <View style={styles.filaBoton}>
                  <MaterialCommunityIcons name="cloud-upload-outline" size={19} color={colores.blanco} />
                  <Text style={styles.textoBotonConfirmar}>Confirmar y Subir</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'flex-end',
  },
  modalContenedor: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    maxHeight: '92%',
    paddingTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 12,
  },
  barraAcento: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 8,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  filaTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconoEncabezado: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tituloModal: {
    fontSize: 16.5,
    fontWeight: '800',
    color: colores.texto,
    letterSpacing: -0.2,
  },
  subtituloModal: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0284C7',
    marginTop: 1,
  },
  botonCerrar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  scrollContenido: {
    paddingBottom: 20,
  },
  marcoImagen: {
    width: '100%',
    height: 320,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    position: 'relative',
    marginBottom: 16,
  },
  imagenEvidencia: {
    width: '100%',
    height: '100%',
  },
  badgeFotoOk: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  textoBadgeFotoOk: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#065F46',
  },
  tarjetaGuia: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  tituloGuia: {
    fontSize: 13,
    fontWeight: '800',
    color: colores.texto,
    marginBottom: 10,
  },
  itemGuia: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  textoGuia: {
    fontSize: 12.5,
    color: colores.textoSuave,
    fontWeight: '500',
    flex: 1,
  },
  pieAcciones: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: colores.blanco,
  },
  botonRepetir: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 48,
    borderRadius: radio.boton,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  textoBotonRepetir: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colores.texto,
  },
  botonConfirmar: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    borderRadius: radio.boton,
    backgroundColor: '#059669', // Verde esmeralda pro
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  botonConfirmarCargando: {
    backgroundColor: '#047857',
    opacity: 0.85,
  },
  botonDeshabilitado: {
    opacity: 0.5,
  },
  filaBoton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  filaCargando: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  textoBotonConfirmar: {
    fontSize: 14,
    fontWeight: '800',
    color: colores.blanco,
  },
});
