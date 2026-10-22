import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colores, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';

// Enlace «Revocar autorización biométrica» (HU33, RF-70) en Mi perfil. Solo si hay algo que revocar (identidad verificada) y
// nunca para el administrador, que no tiene datos biométricos.
export function EnlaceRevocarBiometria() {
  const router = useRouter();
  const { user } = useAuth();
  if (!user || user.role === 'admin' || user.role === 'lavadero' || !user.identidadVerificada) return null;

  return (
    <Pressable
      onPress={() => router.push('/cuenta/revocar' as never)}
      accessibilityRole="link"
      accessibilityLabel="Revocar autorización biométrica"
      style={styles.enlace}
    >
      <Text style={styles.texto}>Revocar autorización biométrica</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Área táctil de 44 dp como el resto de enlaces de la HU33 y la HU28.
  enlace: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  texto: { ...tipografia.etiqueta, color: colores.azul, textDecorationLine: 'underline', textAlign: 'center' },
});
