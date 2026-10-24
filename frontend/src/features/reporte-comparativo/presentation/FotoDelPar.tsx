import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { VisorFoto } from '@/features/reporte-inicial/presentation/VisorFoto';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { useUrlFotoComparativo } from '../application/useUrlFotoComparativo';

// HU19 · T38 · RH19-28 — Una de las dos fotos de un ángulo («Antes» o «Después»), pedida por URL firmada de vida corta (nunca una ruta de Storage). Se toca para verla
// en grande, con zoom (el mismo visor del reporte inicial, sin zonas). Dos fotos del mismo ángulo van lado a lado en la tarjeta del ángulo.
interface Props {
  servicioId: string;
  fotoId: string;
  // «Antes (inicial)» o «Después (final)».
  titulo: string;
  anguloEtiqueta: string;
}

const PROPORCION_INICIAL = 4 / 3;

export function FotoDelPar({ servicioId, fotoId, titulo, anguloEtiqueta }: Props) {
  const { uri, estado, reintentar } = useUrlFotoComparativo(servicioId, fotoId);
  const [proporcion, setProporcion] = useState(PROPORCION_INICIAL);
  const [visorAbierto, setVisorAbierto] = useState(false);
  const nombre = `${titulo}, ${anguloEtiqueta}`;

  return (
    <View style={styles.columna}>
      <Text style={styles.titulo}>{titulo}</Text>
      <View style={[styles.marco, { aspectRatio: proporcion }]}>
        {uri !== null ? (
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setVisorAbierto(true)} accessibilityRole="imagebutton" accessibilityLabel={`Ver en grande: ${nombre}`}>
            <Image
              source={{ uri }}
              style={StyleSheet.absoluteFill}
              resizeMode="stretch"
              onLoad={(e) => {
                const { width, height } = e.nativeEvent.source;
                if (width > 0 && height > 0) setProporcion(width / height);
              }}
            />
          </Pressable>
        ) : estado === 'error' ? (
          <View style={styles.centro}>
            <Text style={styles.ayuda}>No pudimos mostrar esta foto.</Text>
            <Pressable onPress={reintentar} accessibilityRole="button" accessibilityLabel={`Reintentar: ${nombre}`} style={({ pressed }) => [styles.reintentar, pressed && styles.presionado]}>
              <MaterialCommunityIcons name="reload" size={20} color={colores.azul} />
              <Text style={styles.reintentarTexto}>Reintentar</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.centro}>
            <ActivityIndicator color={colores.azul} />
            <Text style={styles.ayuda}>Cargando foto…</Text>
          </View>
        )}
      </View>
      {uri !== null ? <VisorFoto visible={visorAbierto} onCerrar={() => setVisorAbierto(false)} uri={uri} proporcion={proporcion} etiqueta={nombre} dibujables={[]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  columna: { flex: 1, gap: 6 },
  titulo: { ...tipografia.etiqueta, color: colores.texto },
  marco: { width: '100%', borderRadius: radio.campo, overflow: 'hidden', backgroundColor: colores.espuma },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 8 },
  ayuda: { ...tipografia.ayuda, color: colores.textoSuave, textAlign: 'center' },
  reintentar: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.azul,
    backgroundColor: colores.blanco,
  },
  reintentarTexto: { ...tipografia.etiqueta, color: colores.azul },
  presionado: { opacity: 0.85 },
});
