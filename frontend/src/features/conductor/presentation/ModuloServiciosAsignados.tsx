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
          <MaterialCommunityIcons name="tune-variant" size={11.5} color={colores.azul} />
          <Text style={styles.textoFiltros}>Filtros auto</Text>
        </TouchableOpacity>
      </View>

      {/* Tarjeta de estado vacío alineada con el estilo de HomeCliente */}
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
    gap: 8,
  },
  filaTitulo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  tituloSeccion: {
    ...tipografia.cuerpoFuerte,
    fontSize: 16.5,
    fontWeight: '700',
    color: colores.texto,
    letterSpacing: -0.3,
  },
  pillPendientes: {
    backgroundColor: colores.espuma,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  textoPendientes: {
    ...tipografia.ayuda,
    fontSize: 10.5,
    color: colores.azulProfundo,
    fontWeight: '600',
  },
  botonFiltros: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colores.espuma,
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 8,
    flexShrink: 0,
  },
  textoFiltros: {
    ...tipografia.ayuda,
    fontSize: 10.5,
    color: colores.azul,
    fontWeight: '600',
  },
  tarjetaVacia: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 18,
    gap: 14,
    borderWidth: 1,
    borderColor: colores.borde,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  circuloIcono: {
    width: 44,
    height: 44,
    borderRadius: radio.campo,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bloqueTextos: {
    flex: 1,
    gap: 4,
  },
  tituloVacio: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
  },
  descripcionVacia: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
    lineHeight: 21,
  },
});
