import { Stack } from 'expo-router';

// Pasos de la solicitud del servicio (HU06): dirección → fecha y hora → resumen → confirmación.
// Cada pantalla pone su propio encabezado (FondoLavado con barra fija y flecha de volver).
export default function SolicitarLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      {/* Ya creada la solicitud no se vuelve a los pasos con el gesto de atrás (iOS); en Android lo cubre BackHandler. */}
      <Stack.Screen name="confirmacion" options={{ gestureEnabled: false }} />
    </Stack>
  );
}
