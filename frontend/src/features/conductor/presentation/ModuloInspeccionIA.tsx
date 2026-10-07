import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';

interface ModuloInspeccionIAProps {
  onPressInspeccion?: () => void;
  onPressReportes?: () => void;
}

export function ModuloInspeccionIA({
  onPressInspeccion,
  onPressReportes,
}: ModuloInspeccionIAProps) {
  return (
    <View style={styles.contenedor}>
      <Text style={styles.tituloSeccion}>Inspección y Reportes de IA</Text>

      <View style={styles.filaBotones}>
        {/* Botón 1: Registrar inspección */}
        <TouchableOpacity
          style={styles.tarjetaAccion}
          activeOpacity={0.8}
          onPress={onPressInspeccion}
        >
          <View style={[styles.iconoContenedor, { backgroundColor: '#E3F2FD' }]}>
            <MaterialCommunityIcons name="camera-iris" size={24} color={colores.azul} />
          </View>
          <View style={styles.textosAccion}>
            <Text style={styles.tituloAccion}>Nueva Inspección</Text>
            <Text style={styles.subtituloAccion}>Captura guiada con IA</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={20} color={colores.textoSuave} />
        </TouchableOpacity>

        {/* Botón 2: Ver reportes fotográficos */}
        <TouchableOpacity
          style={styles.tarjetaAccion}
          activeOpacity={0.8}
          onPress={onPressReportes}
        >
          <View style={[styles.iconoContenedor, { backgroundColor: '#E8F5E9' }]}>
            <MaterialCommunityIcons name="file-document-check-outline" size={24} color="#007550" />
          </View>
          <View style={styles.textosAccion}>
            <Text style={styles.tituloAccion}>Reportes de IA</Text>
            <Text style={styles.subtituloAccion}>Historial fotográfico</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={20} color={colores.textoSuave} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    gap: 12,
  },
  tituloSeccion: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
    fontSize: 18,
  },
  filaBotones: {
    gap: 10,
  },
  tarjetaAccion: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 14,
    borderWidth: 1,
    borderColor: colores.borde,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
    gap: 12,
  },
  iconoContenedor: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textosAccion: {
    flex: 1,
    gap: 2,
  },
  tituloAccion: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
  },
  subtituloAccion: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
  },
});
