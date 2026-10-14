import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { LavaderoSalida } from '../domain/lavadero';

interface Props {
  lavadero: LavaderoSalida;
  onPress: (lavadero: LavaderoSalida) => void;
}

export function LavaderoCatalogoCard({ lavadero, onPress }: Props) {
  const imagenUri =
    lavadero.fotoUrl ||
    'https://images.unsplash.com/photo-1520340356584-f9917d1eea6f?auto=format&fit=crop&w=800&q=80';

  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={() => onPress(lavadero)}
      style={styles.tarjeta}
      accessibilityRole="button"
      accessibilityLabel={`Lavadero aliado ${lavadero.nombre}`}
    >
      <View style={styles.imagenContenedor}>
        <Image source={{ uri: imagenUri }} style={styles.imagen} resizeMode="cover" />
        <View style={styles.badgeAliado}>
          <MaterialCommunityIcons name="shield-check" size={14} color={colores.blanco} />
          <Text style={styles.badgeAliadoTexto}>Lavadero Aliado</Text>
        </View>
      </View>

      <View style={styles.cuerpo}>
        <Text style={styles.titulo} numberOfLines={1}>
          {lavadero.nombre}
        </Text>

        {lavadero.direccion ? (
          <View style={styles.filaDato}>
            <MaterialCommunityIcons name="map-marker-outline" size={16} color={colores.azul} />
            <Text style={styles.textoDato} numberOfLines={2}>
              {lavadero.direccion}
            </Text>
          </View>
        ) : null}

        {lavadero.horarios ? (
          <View style={styles.filaDato}>
            <MaterialCommunityIcons name="clock-time-four-outline" size={16} color={colores.textoSuave} />
            <Text style={styles.textoDatoSuave} numberOfLines={1}>
              {lavadero.horarios}
            </Text>
          </View>
        ) : null}

        <View style={styles.separador} />

        <View style={styles.pie}>
          <Text style={styles.accionTexto}>Ver paquetes disponibles</Text>
          <MaterialCommunityIcons name="chevron-right" size={20} color={colores.azul} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    marginBottom: 16,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: colores.borde,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  imagenContenedor: {
    width: '100%',
    height: 140,
    backgroundColor: '#E2E8F0',
    position: 'relative',
  },
  imagen: {
    width: '100%',
    height: '100%',
  },
  badgeAliado: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeAliadoTexto: {
    color: colores.blanco,
    fontSize: 11,
    fontWeight: '700',
  },
  cuerpo: {
    padding: 16,
  },
  titulo: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 18,
    marginBottom: 8,
  },
  filaDato: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 4,
  },
  textoDato: {
    ...tipografia.cuerpo,
    fontSize: 14,
    color: colores.texto,
    flex: 1,
    lineHeight: 19,
  },
  textoDatoSuave: {
    ...tipografia.detalle,
    fontSize: 13,
    color: colores.textoSuave,
    flex: 1,
  },
  separador: {
    height: 1,
    backgroundColor: colores.borde,
    marginTop: 12,
    marginBottom: 10,
  },
  pie: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accionTexto: {
    ...tipografia.cuerpoFuerte,
    color: colores.azul,
    fontSize: 14,
  },
});
