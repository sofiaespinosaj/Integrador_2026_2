import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { LIMITE_COMENTARIO_HALLAZGO, type MarcaBorrador } from '../domain/respuesta';

// HU15 · T39 · RH15-29, RH15-30 — Lo que el CLIENTE puede decir de un hallazgo: «No coincide» (un interruptor accesible) y un comentario corto. Va al pie de la fila
// del hallazgo. Es solo borrador: nada se manda hasta que responde el reporte.
interface Props {
  marca: MarcaBorrador;
  deshabilitado?: boolean;
  onCambiar: (marca: MarcaBorrador) => void;
}

export function MarcaHallazgo({ marca, deshabilitado = false, onCambiar }: Props) {
  return (
    <View style={styles.contenedor}>
      <Pressable
        onPress={() => onCambiar({ ...marca, noCoincide: !marca.noCoincide })}
        disabled={deshabilitado}
        accessibilityRole="switch"
        accessibilityLabel="No coincide"
        accessibilityHint="Márcalo si este daño no es como lo ves en tu vehículo"
        accessibilityState={{ checked: marca.noCoincide }}
        style={({ pressed }) => [styles.interruptor, marca.noCoincide && styles.interruptorActivo, deshabilitado && styles.inactivo, pressed && styles.presionado]}
      >
        <MaterialCommunityIcons name={marca.noCoincide ? 'close-circle' : 'close-circle-outline'} size={20} color={marca.noCoincide ? colores.blanco : colores.azul} />
        <Text style={[styles.interruptorTexto, marca.noCoincide && styles.interruptorTextoActivo]}>No coincide</Text>
      </Pressable>
      <TextInput
        value={marca.comentario}
        onChangeText={(comentario) => onCambiar({ ...marca, comentario })}
        editable={!deshabilitado}
        maxLength={LIMITE_COMENTARIO_HALLAZGO}
        multiline
        placeholder="Comentario sobre este daño (opcional)"
        placeholderTextColor={colores.textoSuave}
        keyboardAppearance="light"
        accessibilityLabel="Comentario sobre este daño"
        style={styles.comentario}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { gap: 8 },
  interruptor: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.azul,
    backgroundColor: colores.blanco,
  },
  interruptorActivo: { backgroundColor: colores.azul },
  interruptorTexto: { ...tipografia.etiqueta, color: colores.azul },
  interruptorTextoActivo: { color: colores.blanco },
  inactivo: { opacity: 0.5 },
  presionado: { opacity: 0.85 },
  comentario: {
    ...tipografia.cuerpo,
    minHeight: 44,
    color: colores.texto,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: radio.campo,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colores.blanco,
  },
});
