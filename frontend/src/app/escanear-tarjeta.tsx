import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView, StyleSheet } from 'react-native';
import { colores } from '@/core/ui/tema';
import { PantallaEscanearTarjeta } from '@/features/vehiculos/presentation/PantallaEscanearTarjeta';

/**
 * Ruta: /escanear-tarjeta
 * Pantalla de escaneo de la Tarjeta de Propiedad Vehicular (HU03).
 * Soporta registro de nuevo vehículo y re-escaneo para actualización.
 */
export default function EscanearTarjeta() {
  const { vehiculoId, placaEsperada } = useLocalSearchParams<{
    vehiculoId?: string;
    placaEsperada?: string;
  }>();

  const handleGuardado = () => {
    // Redirige al perfil tras registrar o actualizar el vehículo exitosamente
    router.replace('/(app)/perfil');
  };

  const handleCancelar = () => {
    router.back();
  };

  return (
    <SafeAreaView style={styles.contenedor}>
      <PantallaEscanearTarjeta
        onGuardado={handleGuardado}
        onCancelar={handleCancelar}
        vehiculoId={vehiculoId}
        placaEsperada={placaEsperada}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: colores.fondo },
});
