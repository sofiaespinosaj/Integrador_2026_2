import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { TEXTO_GUIA_NO_DISPONIBLE, TEXTO_SIN_FOTO_INICIAL, type EstadoGuia } from '../domain/guiaFoto';

// HU18 · T31, T31b — Foto de la inspección inicial de este ángulo, pequeña junto a la cámara, para tomar la final desde el mismo lugar (D7).
// Con un toque se AMPLÍA. Es solo una ayuda y no bloquea la captura:
//  · con foto: miniatura ampliable;
//  · sin foto inicial de este ángulo: lo dice (no es un error);
//  · no se pudo saber: lo dice con otro texto, sin hacerse pasar por «sin foto»;
//  · cargando: no muestra nada.
interface Props {
  guia: EstadoGuia;
  titulo: string;
}

export function GuiaFotoInicial({ guia, titulo }: Props) {
  const [ampliada, setAmpliada] = useState(false);

  if (guia.tipo === 'cargando') return null;
  if (guia.tipo === 'sin_foto' || guia.tipo === 'error') {
    return (
      <View style={styles.caja} accessible accessibilityLabel={guia.tipo === 'sin_foto' ? TEXTO_SIN_FOTO_INICIAL : TEXTO_GUIA_NO_DISPONIBLE}>
        <Text style={styles.texto}>{guia.tipo === 'sin_foto' ? TEXTO_SIN_FOTO_INICIAL : TEXTO_GUIA_NO_DISPONIBLE}</Text>
      </View>
    );
  }

  return (
    <View style={styles.caja}>
      <Pressable
        onPress={() => setAmpliada(true)}
        accessibilityRole="button"
        accessibilityLabel={`Ampliar la foto inicial de ${titulo}`}
        style={({ pressed }) => [styles.miniatura, pressed && styles.presionada]}
      >
        <Image source={{ uri: guia.url }} style={styles.foto} resizeMode="cover" accessibilityLabel={`Foto inicial de ${titulo}, como guía`} />
      </Pressable>
      <Text style={styles.texto}>Así se recibió</Text>

      <Modal visible={ampliada} transparent animationType="fade" onRequestClose={() => setAmpliada(false)} supportedOrientations={['portrait', 'landscape']}>
        <View style={styles.fondo} accessibilityViewIsModal>
          <Image source={{ uri: guia.url }} style={styles.fotoGrande} resizeMode="contain" accessibilityLabel={`Foto inicial de ${titulo}, ampliada`} />
          <Pressable onPress={() => setAmpliada(false)} accessibilityRole="button" accessibilityLabel="Cerrar la foto ampliada" style={({ pressed }) => [styles.cerrar, pressed && styles.presionada]}>
            <Text style={styles.cerrarTexto}>Cerrar</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { alignItems: 'center', gap: 4 },
  miniatura: { minWidth: 44, minHeight: 44, borderRadius: radio.campo, overflow: 'hidden' },
  foto: { width: 112, height: 84, borderRadius: radio.campo, borderWidth: 1, borderColor: colores.celeste, backgroundColor: colores.azulProfundo },
  texto: { ...tipografia.ayuda, color: colores.celeste, textAlign: 'center' },
  presionada: { opacity: 0.7 },
  fondo: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 16, backgroundColor: colores.texto },
  fotoGrande: { width: '100%', flex: 1 },
  cerrar: { minHeight: 44, minWidth: 120, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, borderRadius: radio.campo, borderWidth: 1.5, borderColor: colores.blanco },
  cerrarTexto: { ...tipografia.etiqueta, color: colores.blanco },
});
