import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';

interface TarjetasMetricasProps {
  gananciasHoy?: string;
  serviciosCompletados?: number;
}

export function TarjetasMetricas({
  gananciasHoy = '$0 COP',
  serviciosCompletados = 0,
}: TarjetasMetricasProps) {
  return (
    <View style={styles.contenedor}>
      {/* Tarjeta 1: Ganancias Hoy */}
      <View style={styles.tarjeta}>
        <View style={styles.filaCabecera}>
          <Text style={styles.etiqueta}>Hoy</Text>
          <View style={styles.iconoBadge}>
            <MaterialCommunityIcons name="trending-up" size={17} color={colores.azul} />
          </View>
        </View>
        <View style={styles.cuerpoMetrica}>
          <Text style={styles.valorPrincipal} numberOfLines={1}>
            {gananciasHoy}
          </Text>
          <Text style={styles.subtituloMetrica}>Ganancias acumuladas</Text>
        </View>
      </View>

      {/* Tarjeta 2: Servicios Completados */}
      <View style={styles.tarjeta}>
        <View style={styles.filaCabecera}>
          <Text style={styles.etiqueta}>Servicios</Text>
          <View style={styles.iconoBadge}>
            <MaterialCommunityIcons name="car-wash" size={17} color={colores.azul} />
          </View>
        </View>
        <View style={styles.cuerpoMetrica}>
          <Text style={styles.valorPrincipal}>{serviciosCompletados}</Text>
          <Text style={styles.subtituloMetrica}>Completados hoy</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flexDirection: 'row',
    gap: 12,
  },
  tarjeta: {
    flex: 1,
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 16,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colores.borde,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
    minHeight: 104,
  },
  filaCabecera: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  etiqueta: {
    ...tipografia.etiqueta,
    color: colores.textoSuave,
  },
  iconoBadge: {
    width: 32,
    height: 32,
    borderRadius: radio.campo,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cuerpoMetrica: {
    marginTop: 8,
    gap: 2,
  },
  valorPrincipal: {
    ...tipografia.seccion,
    color: colores.azulProfundo,
    fontWeight: '800',
  },
  subtituloMetrica: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
  },
});
