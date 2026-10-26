import { Stack } from 'expo-router';

// Módulo PQRS (HU30): Mis PQRS, Radicar nueva y Detalle.
// Cada pantalla incluye su propio encabezado mediante FondoLavado.
export default function PqrsLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
