import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { radio, tipografia } from '@/core/ui/tema';

interface BannerModoSoloLecturaProps {
  motivo?: string | null;
}

export function BannerModoSoloLectura({ motivo }: BannerModoSoloLecturaProps) {
  return (
    <View style={styles.contenedor}>
      <MaterialCommunityIcons name="lock-outline" size={20} color="#475569" />
      <View style={styles.columnaTexto}>
        <Text style={styles.titulo}>Chat en modo solo lectura</Text>
        <Text style={styles.descripcion}>
          {motivo || 'El servicio ha finalizado. Puedes consultar el historial en cualquier momento.'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F1F5F9',
    borderTopWidth: 1,
    borderTopColor: '#CBD5E1',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  columnaTexto: {
    flex: 1,
  },
  titulo: {
    ...tipografia.cuerpoFuerte,
    fontSize: 14,
    color: '#334155',
  },
  descripcion: {
    ...tipografia.etiqueta,
    color: '#64748B',
    marginTop: 2,
  },
});
