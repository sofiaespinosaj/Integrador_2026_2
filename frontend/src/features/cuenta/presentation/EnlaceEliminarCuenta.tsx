import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colores, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';

// Enlace de una línea «Eliminar mi cuenta» (HU33, RF-01). Se pone bajo «Cerrar sesión» en Mi perfil y en las pantallas
// por las que pasa una cuenta recién creada (completar registro, políticas, verificar identidad). El administrador no lo ve (RF-53).
export function EnlaceEliminarCuenta() {
  const router = useRouter();
  const { user } = useAuth();
  if (!user || user.role === 'admin' || user.role === 'lavadero') return null;

  return (
    <Pressable
      onPress={() => router.push('/cuenta/eliminar' as never)}
      accessibilityRole="link"
      accessibilityLabel="Eliminar mi cuenta"
      style={styles.enlace}
    >
      <Text style={styles.texto}>Eliminar mi cuenta</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Área táctil de 44 dp como el enlace de la política de servicio (HU28).
  enlace: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  texto: { ...tipografia.etiqueta, color: colores.error, textDecorationLine: 'underline', textAlign: 'center' },
});
