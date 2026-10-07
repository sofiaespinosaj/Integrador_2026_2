import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';
import { Boton } from '@/core/ui/Boton';
import { colores, degradado, radio, tipografia } from '@/core/ui/tema';

interface Props {
  onSolicitar: () => void;
}

// Banner para quien no tiene servicios activos. Texto propio y neutro: sin descuentos, tiempos ni promesas.
export function BannerBienvenida({ onSolicitar }: Props) {
  return (
    <LinearGradient colors={degradado} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.caja}>
      <View style={styles.textos}>
        <Text style={styles.titulo}>¿Listo para tu lavado?</Text>
        <Text style={styles.mensaje}>Elige tu vehículo y el tipo de lavado, y te lo lavamos a domicilio.</Text>
      </View>
      <Boton texto="Solicitar un lavado" variante="secundario" onPress={onSolicitar} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  caja: { borderRadius: radio.tarjeta, padding: 20, gap: 16 },
  textos: { gap: 6 },
  titulo: { ...tipografia.seccion, color: colores.blanco },
  mensaje: { ...tipografia.cuerpo, color: colores.espuma },
});
