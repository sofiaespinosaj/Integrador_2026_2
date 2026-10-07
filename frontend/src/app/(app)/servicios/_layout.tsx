import { Stack } from 'expo-router';

// «Mis servicios» (HU06, ampliación): lista → detalle → editar. Cada pantalla pone su propio encabezado
// (FondoLavado con barra fija y flecha de volver).
export default function ServiciosLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
