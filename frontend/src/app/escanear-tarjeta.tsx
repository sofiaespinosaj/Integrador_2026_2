import { router } from 'expo-router';
import { SafeAreaView, StyleSheet } from 'react-native';
import { colores } from '@/core/ui/tema';
import { PantallaEscanearTarjeta } from '@/features/vehiculos/presentation/PantallaEscanearTarjeta';

/**
 * Ruta: /escanear-tarjeta
 * Pantalla de escaneo de la Tarjeta de Propiedad Vehicular (HU03).
 * Solo accesible con sesión activa y verificación de identidad completada (HU31).
 * Al guardar con éxito, redirige a la página principal (tab index).
 */
export default function EscanearTarjeta() {
  const handleGuardado = () => {
    // Redirige al home tras registrar el vehículo exitosamente
    router.replace('/(app)');
  };

  const handleCancelar = () => {
    router.back();
  };

  return (
    <SafeAreaView style={styles.contenedor}>
      <PantallaEscanearTarjeta
        onGuardado={handleGuardado}
        onCancelar={handleCancelar}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: colores.fondo },
});
