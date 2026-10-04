import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { etiquetaVehiculo } from '../domain/seleccion';
import type { VehiculoSeleccionable } from '../domain/tipos';

interface VehicleSelectorProps {
  vehiculos: VehiculoSeleccionable[];
  vehiculoSeleccionado: VehiculoSeleccionable | null;
  onSelect: (vehiculo: VehiculoSeleccionable) => void;
}

const detalle = (v: VehiculoSeleccionable) => [v.modelo, v.color].filter(Boolean).join(' · ');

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
            <Text style={[styles.texto, isSelected && styles.textoSeleccionado]}>{etiquetaVehiculo(v)}</Text>
            {detalle(v) ? (
              <Text style={[styles.placa, isSelected && styles.textoSeleccionado]}>{detalle(v)}</Text>
            ) : null}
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
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
