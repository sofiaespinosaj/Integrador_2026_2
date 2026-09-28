import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colores, radio } from '@/core/ui/tema';
import type { Vehiculo } from '../domain/tipos';

interface VehicleSelectorProps {
  vehiculos: Vehiculo[];
  vehiculoSeleccionado: Vehiculo | null;
  onSelect: (vehiculo: Vehiculo) => void;
}

export function VehicleSelector({ vehiculos, vehiculoSeleccionado, onSelect }: VehicleSelectorProps) {
  if (!vehiculos || vehiculos.length === 0) {
    return (
      <View style={styles.vacioContainer}>
        <Text style={styles.vacioTexto}>No tienes vehículos registrados.</Text>
      </View>
    );
  }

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
            <Text style={[styles.texto, isSelected && styles.textoSeleccionado]}>
              {v.marca} {v.linea}
            </Text>
            <Text style={[styles.placa, isSelected && styles.textoSeleccionado]}>
              {v.placa.toUpperCase()}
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
  vacioContainer: {
    padding: 20,
    alignItems: 'center',
    backgroundColor: colores.errorFondo,
    borderRadius: radio.campo,
    marginBottom: 20,
  },
  vacioTexto: {
    color: colores.texto,
    fontSize: 16,
  },
  tarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: radio.campo,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colores.borde,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tarjetaSeleccionada: {
    borderColor: colores.azulMedio,
    backgroundColor: colores.espuma,
  },
  texto: {
    fontSize: 16,
    fontWeight: '600',
    color: colores.texto,
  },
  placa: {
    fontSize: 14,
    color: colores.textoSuave,
    fontWeight: 'bold',
  },
  textoSeleccionado: {
    color: colores.azulProfundo,
  },
});
