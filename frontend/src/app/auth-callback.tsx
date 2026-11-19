import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colores } from '@/core/ui/tema';

// Pantalla puente para el deep link de Google OAuth (lavacarti://auth-callback).
// Cierra el flujo de retorno y redirige suavemente al perfil o pantalla principal.
export default function AuthCallbackScreen() {
  const router = useRouter();

  useEffect(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(app)');
    }
  }, [router]);

  return (
    <View style={styles.raiz}>
      <ActivityIndicator size="large" color={colores.azul} />
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colores.fondo,
  },
});
