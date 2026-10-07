import React from 'react';
import { StyleSheet, Text, View, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';

interface ModuloServiciosAsignadosProps {
  onPressFiltros?: () => void;
}

export function ModuloServiciosAsignados({
  onPressFiltros,
}: ModuloServiciosAsignadosProps) {
  return (
    <View style={styles.contenedor}>
      {/* Cabecera de la sección */}
      <View style={styles.cabecera}>
        <View style={styles.filaTitulo}>
          <Text style={styles.tituloSeccion}>Servicios Asignados</Text>
          <View style={styles.pillPendientes}>
            <Text style={styles.textoPendientes}>0 pendientes</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.botonFiltros}
          activeOpacity={0.7}
          onPress={onPressFiltros}
        >
          <MaterialCommunityIcons name="tune-variant" size={16} color={colores.azul} />
          <Text style={styles.textoFiltros}>Filtros auto</Text>
        </TouchableOpacity>
      </View>

      {/* Tarjeta de estado vacío (Sin servicios en cola) */}
      <View style={styles.tarjetaVacia}>
        <View style={styles.circuloIcono}>
          <MaterialCommunityIcons name="key-variant" size={24} color={colores.azul} />
        </View>

        <View style={styles.bloqueTextos}>
          <Text style={styles.tituloVacio}>Sin servicios en cola</Text>
          <Text style={styles.descripcionVacia}>
            Mantén el volumen activado. Al asignarse un vehículo verás la ruta, tipo de lavado y valor garantizado.
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    gap: 12,
  },
  cabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filaTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tituloSeccion: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
    fontSize: 18,
  },
  pillPendientes: {
    backgroundColor: '#EAECEF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  textoPendientes: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    fontWeight: '600',
  },
  botonFiltros: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  textoFiltros: {
    ...tipografia.ayuda,
    color: colores.azul,
    fontWeight: '700',
  },
  tarjetaVacia: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F0F4FA',
    borderRadius: radio.tarjeta,
    padding: 18,
    gap: 16,
    borderWidth: 1,
    borderColor: '#E2EAF4',
  },
  circuloIcono: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#D9E6F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bloqueTextos: {
    flex: 1,
    gap: 6,
  },
  tituloVacio: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
    fontSize: 16,
  },
  descripcionVacia: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
    lineHeight: 20,
    fontSize: 14,
  },
});
