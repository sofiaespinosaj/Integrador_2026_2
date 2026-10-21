import { Image, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';

// HU18 · T31 — Foto de la inspección inicial de este ángulo, pequeña junto a la cámara, para tomar la final desde el mismo lugar (D7).
// Es solo una ayuda: no se toca y no tapa la silueta. Sin foto (url null) no se muestra nada y la captura sigue como siempre.
interface Props {
  url: string | null;
  titulo: string;
}

export function GuiaFotoInicial({ url, titulo }: Props) {
  if (!url) return null;
  return (
    <View style={styles.caja} pointerEvents="none">
      <Image source={{ uri: url }} style={styles.foto} resizeMode="cover" accessibilityLabel={`Foto inicial de ${titulo}, como guía`} />
      <Text style={styles.texto}>Así se recibió</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { alignItems: 'center', gap: 4 },
  foto: { width: 112, height: 84, borderRadius: radio.campo, borderWidth: 1, borderColor: colores.celeste, backgroundColor: colores.azulProfundo },
  texto: { ...tipografia.ayuda, color: colores.celeste, textAlign: 'center' },
});
