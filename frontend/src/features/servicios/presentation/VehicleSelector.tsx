import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { detalleVehiculo, tituloVehiculo } from '../domain/seleccion';
import type { VehiculoSeleccionable } from '../domain/tipos';

interface VehicleSelectorProps {
  vehiculos: VehiculoSeleccionable[];
  vehiculoSeleccionado: VehiculoSeleccionable | null;
  onSelect: (vehiculo: VehiculoSeleccionable) => void;
}

// El aviso de «sin vehículos» y el botón para registrar uno los maneja la pantalla.
export function VehicleSelector({ vehiculos, vehiculoSeleccionado, onSelect }: VehicleSelectorProps) {
  return (
    <View style={styles.container}>
      {vehiculos.map((v) => {
        const isSelected = vehiculoSeleccionado?.id === v.id;
        return (
          <TouchableOpacity
            key={v.id}
            activeOpacity={0.8}
            style={[styles.tarjeta, isSelected && styles.tarjetaSeleccionada]}
            onPress={() => onSelect(v)}
          >
            {/* Si no cabe, el texto baja de línea y, pasadas dos líneas, se recorta con «…». */}
            <Text style={[styles.texto, isSelected && styles.textoSeleccionado]} numberOfLines={2} ellipsizeMode="tail">
              {tituloVehiculo(v)}
            </Text>
            <Text style={[styles.placa, isSelected && styles.textoSeleccionado]} numberOfLines={2} ellipsizeMode="tail">
              {detalleVehiculo(v)}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 20,
  },
  tarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: radio.campo,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colores.borde,
    gap: 2,
  },
  tarjetaSeleccionada: {
    borderColor: colores.azulMedio,
    backgroundColor: colores.espuma,
  },
  texto: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
  },
  placa: {
    ...tipografia.etiqueta,
    color: colores.textoSuave,
  },
  textoSeleccionado: {
    color: colores.azulProfundo,
  },
});
