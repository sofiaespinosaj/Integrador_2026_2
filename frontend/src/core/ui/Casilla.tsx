import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores } from './tema';

interface Props {
  marcada: boolean;
  onCambiar: (marcada: boolean) => void;
  children: ReactNode;
}

// Casilla de aceptación. Empieza como la pase quien la usa (en registro, siempre sin marcar: RF-02).
export function Casilla({ marcada, onCambiar, children }: Props) {
  return (
    <Pressable
      onPress={() => onCambiar(!marcada)}
      style={styles.fila}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: marcada }}
      hitSlop={6}
    >
      <View style={[styles.caja, marcada && styles.cajaMarcada]}>
        {marcada && <MaterialCommunityIcons name="check-bold" size={16} color={colores.blanco} />}
      </View>
      <Text style={styles.texto}>{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // minHeight 44: área táctil mínima de la fila completa aunque la etiqueta quepa en una sola línea (HU28, RNF-05).
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14, minHeight: 44 },
  caja: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colores.borde,
    backgroundColor: colores.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cajaMarcada: { borderColor: colores.azul, backgroundColor: colores.azul },
  texto: { flex: 1, fontSize: 14, color: colores.texto, lineHeight: 20 },
});
