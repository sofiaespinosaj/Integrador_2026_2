import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { formatearCop } from '../domain/precio';
import { tipoSeleccionable } from '../domain/seleccion';
import type { TipoLavado } from '../domain/tipos';

interface WashTypeCardProps {
  tipo: TipoLavado;
  selected: boolean;
  onSelect: (tipo: TipoLavado) => void;
}

export function WashTypeCard({ tipo, selected, onSelect }: WashTypeCardProps) {
  // Sin precio válido se muestra «Precio no disponible» y no se puede elegir.
  const disponible = tipoSeleccionable(tipo);
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      disabled={!disponible}
      accessibilityState={{ disabled: !disponible, selected }}
      style={[styles.tarjeta, selected && styles.tarjetaSeleccionada, !disponible && styles.tarjetaNoDisponible]}
      onPress={() => onSelect(tipo)}
    >
      <View style={styles.header}>
        <Text style={[styles.titulo, selected && styles.textoSeleccionado]}>{tipo.nombre}</Text>
        <Text style={[styles.precio, selected && styles.textoSeleccionado]}>
          {formatearCop(tipo.precioBase)}
        </Text>
      </View>
      {tipo.descripcion ? (
        <Text style={[styles.descripcion, selected && styles.descripcionSeleccionada]}>{tipo.descripcion}</Text>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 20,
    marginBottom: 16,
    borderWidth: 2,
    borderColor: colores.borde,
  },
  tarjetaSeleccionada: {
    borderColor: colores.azulMedio,
    backgroundColor: colores.azulProfundo,
  },
  tarjetaNoDisponible: {
    opacity: 0.55,
  },
  // Nombre y precio comparten fila; si no caben, el precio baja a la línea siguiente (no se sale).
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    columnGap: 12,
    marginBottom: 8,
  },
  titulo: {
    ...tipografia.seccion,
    flexShrink: 1,
    color: colores.texto,
  },
  precio: {
    ...tipografia.seccion,
    flexShrink: 0,
    color: colores.azulMedio,
  },
  descripcion: {
    ...tipografia.detalle,
    color: colores.textoSuave,
  },
  textoSeleccionado: {
    color: colores.blanco,
  },
  descripcionSeleccionada: {
    color: colores.espuma,
  },
});
