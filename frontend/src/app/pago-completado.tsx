import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colores } from '@/core/ui/tema';
import { destinoPagoCompletado } from '@/features/servicios/domain/pagos';

// HU21: destino del deep link lavacarti://pago-completado que abre el retorno de Megapagos (GET /pagos/megapagos/retorno).
// Si la app ya estaba en el flujo de pago (resumen o reintento), se cierra sola y ese flujo consulta el estado; si la app
// se abrió desde cero, lleva al detalle del servicio, donde está el estado del pago.
export default function PagoCompletadoScreen() {
  const router = useRouter();
  const { servicioId } = useLocalSearchParams<{ servicioId?: string }>();

  useEffect(() => {
    const destino = destinoPagoCompletado(router.canGoBack(), servicioId);
    if (destino === 'atras') router.back();
    else router.replace(destino as Href);
  }, [router, servicioId]);

  return (
    <View style={styles.raiz}>
      <ActivityIndicator size="large" color={colores.azul} />
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colores.fondo },
});
