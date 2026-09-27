import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colores } from './tema';

interface Props {
  texto: string;
  tipo?: 'error' | 'info';
}

export function Aviso({ texto, tipo = 'error' }: Props) {
  const error = tipo === 'error';
  return (
    <View style={[styles.caja, { backgroundColor: error ? colores.errorFondo : colores.infoFondo }]} accessibilityRole="alert">
      <MaterialCommunityIcons
        name={error ? 'alert-circle-outline' : 'information-outline'}
        size={20}
        color={error ? colores.error : colores.info}
      />
      <Text style={[styles.texto, { color: error ? colores.error : colores.info }]}>{texto}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, marginBottom: 16 },
  texto: { flex: 1, fontSize: 14, fontWeight: '500' },
});
