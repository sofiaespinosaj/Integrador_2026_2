import { Stack } from 'expo-router';

// Eliminación de cuenta (HU33). Cada pantalla pone su propio encabezado (FondoLavado con barra fija y flecha de volver).
export default function CuentaLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
