import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio } from './tema';

interface Props {
  texto: string;
  onPress: () => void;
  variante?: 'primario' | 'secundario';
  cargando?: boolean;
  deshabilitado?: boolean;
  icono?: ComponentProps<typeof MaterialCommunityIcons>['name'];
}

export function Boton({ texto, onPress, variante = 'primario', cargando, deshabilitado, icono }: Props) {
  const inactivo = deshabilitado || cargando;
  const primario = variante === 'primario';

  return (
    <Pressable
      onPress={onPress}
      disabled={inactivo}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactivo, busy: cargando }}
      style={({ pressed }) => [styles.base, !primario && styles.secundario, inactivo && styles.inactivo, pressed && styles.presionado]}
    >
      {primario && (
        <LinearGradient
          colors={[colores.azulMedio, colores.azul]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      {cargando ? (
        <ActivityIndicator color={primario ? colores.blanco : colores.azul} />
      ) : (
        <View style={styles.fila}>
          {icono && <MaterialCommunityIcons name={icono} size={20} color={primario ? colores.blanco : colores.azul} />}
          <Text style={[styles.texto, !primario && styles.textoSecundario]}>{texto}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    height: 54,
    borderRadius: radio.boton,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  secundario: { borderWidth: 1.5, borderColor: colores.azul, backgroundColor: colores.blanco },
  inactivo: { opacity: 0.5 },
  presionado: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  texto: { fontSize: 17, fontWeight: '700', color: colores.blanco },
  textoSecundario: { color: colores.azul },
});
