import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@/features/auth/application/AuthContext';
import { Boton } from '@/core/ui/Boton';
import { colores } from '@/core/ui/tema';

// Al abrir la App no se pudo validar la sesión por falta de conexión. La sesión NO se borra.
export default function SinConexion() {
  const { reintentar } = useAuth();

  return (
    <View style={styles.raiz}>
      <View style={styles.icono}>
        <MaterialCommunityIcons name="wifi-off" size={48} color={colores.azul} />
      </View>
      <Text style={styles.titulo}>No se pudo conectar con el servidor</Text>
      <Text style={styles.texto}>Revisa tu conexión a internet e intenta de nuevo.</Text>
      <View style={styles.boton}>
        <Boton texto="Reintentar" onPress={reintentar} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: colores.fondo },
  icono: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  titulo: { fontSize: 20, fontWeight: '700', color: colores.texto, textAlign: 'center' },
  texto: { marginTop: 8, fontSize: 15, color: colores.textoSuave, textAlign: 'center' },
  boton: { alignSelf: 'stretch', marginTop: 28 },
});
