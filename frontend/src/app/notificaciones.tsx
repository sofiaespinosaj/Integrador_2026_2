import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';

// Pantalla mínima de notificaciones (HU36). Todavía no existe un sistema de notificaciones: se muestra el estado vacío.
// Cuando exista, esta es la pantalla que se amplía; la campana de Inicio ya lleva aquí.
export default function NotificacionesScreen() {
  const router = useRouter();
  const volver = () => (router.canGoBack() ? router.back() : router.replace('/' as Href));

  return (
    <FondoLavado titulo="Notificaciones" subtitulo="Tus avisos de LavaCarTi" encabezadoFijo onVolver={volver}>
      <View style={styles.vacio}>
        <MaterialCommunityIcons name="bell-outline" size={48} color={colores.textoSuave} />
        <Text style={styles.texto}>Aún no tienes notificaciones</Text>
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  vacio: { alignItems: 'center', gap: 12, paddingVertical: 32 },
  texto: { ...tipografia.cuerpoFuerte, textAlign: 'center', color: colores.textoSuave },
});
