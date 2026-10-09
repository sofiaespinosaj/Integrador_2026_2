import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { LavaderoSalida } from '../domain/lavadero';

interface Props {
  lavadero: LavaderoSalida;
  selected: boolean;
  onSelect: (lavadero: LavaderoSalida) => void;
}

export function LavaderoCard({ lavadero, selected, onSelect }: Props) {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={() => onSelect(lavadero)}
      style={[styles.tarjeta, selected && styles.tarjetaSeleccionada]}
    >
      <View style={styles.encabezado}>
        <Text style={[styles.titulo, selected && styles.textoSeleccionado]}>{lavadero.nombre}</Text>
        {selected && <MaterialIcons name="check-circle" size={24} color={colores.exito} />}
      </View>
      
      {lavadero.direccion && (
        <Text style={styles.detalle} numberOfLines={2} ellipsizeMode="tail">
          <MaterialIcons name="location-on" size={14} color={colores.textoSuave} /> {lavadero.direccion}
        </Text>
      )}
      
      {lavadero.horarios && (
        <Text style={styles.detalle} numberOfLines={1} ellipsizeMode="tail">
          <MaterialIcons name="access-time" size={14} color={colores.textoSuave} /> {lavadero.horarios}
        </Text>
      )}
      
      {lavadero.telefono && (
        <Text style={styles.detalle} numberOfLines={1} ellipsizeMode="tail">
          <MaterialIcons name="phone" size={14} color={colores.textoSuave} /> {lavadero.telefono}
        </Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.fondo,
    borderRadius: radio.tarjeta,
    padding: 16,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    // Sombra suave
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  tarjetaSeleccionada: {
    backgroundColor: colores.espuma,
    borderColor: colores.azulMedio,
  },
  encabezado: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  titulo: {
    ...tipografia.subtitulo,
    color: colores.texto,
    flex: 1,
  },
  textoSeleccionado: {
    color: colores.azulProfundo,
  },
  detalle: {
    ...tipografia.cuerpoOpcion,
    color: colores.textoSecundario,
    marginTop: 4,
  },
});
