import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { esBajaConfianza, type HallazgoNumerado } from '../domain/hallazgos';
import { ZonaAproximada } from './ZonaAproximada';

// HU15 — La foto del reporte en pantalla completa, con ZOOM: pellizcar para acercar, arrastrar para moverse y doble toque para volver. Lo usan el conductor y el
// cliente (los dos ven la foto con FotoConZonas). Las zonas aproximadas van encima y crecen con la foto. Sin dependencias nuevas: gesture-handler y reanimated
// ya vienen con la app. Se cierra con «Cerrar» o con «atrás».
interface Props {
  visible: boolean;
  onCerrar: () => void;
  uri: string;
  // ancho / alto de la foto, para que las zonas coincidan.
  proporcion: number;
  etiqueta: string;
  // Hallazgos de esta foto que se dibujan (sin los descartados).
  dibujables: readonly HallazgoNumerado[];
}

const ZOOM_MAXIMO = 5;

export function VisorFoto({ visible, onCerrar, uri, proporcion, etiqueta, dibujables }: Props) {
  const { width, height } = useWindowDimensions();
  // La foto entra entera en la pantalla (deja sitio arriba para el título y el botón).
  const alto = Math.min(width / proporcion, height * 0.8);
  const ancho = alto * proporcion;

  const escala = useSharedValue(1);
  const escalaInicio = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const xInicio = useSharedValue(0);
  const yInicio = useSharedValue(0);

  const reiniciar = () => {
    'worklet';
    escala.value = withTiming(1);
    x.value = withTiming(0);
    y.value = withTiming(0);
  };

  const pellizco = Gesture.Pinch()
    .onStart(() => {
      escalaInicio.value = escala.value;
    })
    .onUpdate((e) => {
      escala.value = Math.min(Math.max(escalaInicio.value * e.scale, 1), ZOOM_MAXIMO);
    })
    .onEnd(() => {
      if (escala.value <= 1.01) reiniciar();
    });

  const arrastre = Gesture.Pan()
    .averageTouches(true)
    .onStart(() => {
      xInicio.value = x.value;
      yInicio.value = y.value;
    })
    .onUpdate((e) => {
      if (escala.value <= 1) return;
      // No deja que la foto se salga más allá de su borde.
      const limiteX = (ancho * (escala.value - 1)) / 2;
      const limiteY = (alto * (escala.value - 1)) / 2;
      x.value = Math.min(Math.max(xInicio.value + e.translationX, -limiteX), limiteX);
      y.value = Math.min(Math.max(yInicio.value + e.translationY, -limiteY), limiteY);
    });

  const dobleToque = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (escala.value > 1) reiniciar();
      else escala.value = withTiming(2.5);
    });

  const gestos = Gesture.Race(dobleToque, Gesture.Simultaneous(pellizco, arrastre));

  const estilo = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: escala.value }],
  }));

  // Al cerrar, la próxima vez se abre sin zoom.
  useEffect(() => {
    if (visible) return;
    escala.set(1);
    x.set(0);
    y.set(0);
  }, [visible, escala, x, y]);

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onCerrar} supportedOrientations={['portrait']}>
      <GestureHandlerRootView style={styles.pantalla}>
        <View style={styles.cabecera}>
          <Text style={styles.titulo} numberOfLines={1}>
            {etiqueta}
          </Text>
          <Pressable onPress={onCerrar} accessibilityRole="button" accessibilityLabel="Cerrar" style={({ pressed }) => [styles.cerrar, pressed && styles.presionado]}>
            <MaterialCommunityIcons name="close" size={22} color={colores.blanco} />
            <Text style={styles.cerrarTexto}>Cerrar</Text>
          </Pressable>
        </View>

        <View style={styles.centro}>
          <GestureDetector gesture={gestos}>
            <Animated.View style={[{ width: ancho, height: alto }, estilo]}>
              <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" accessibilityIgnoresInvertColors />
              {dibujables.map(({ hallazgo, numero }) =>
                hallazgo.zona ? <ZonaAproximada key={hallazgo.id} zona={hallazgo.zona} numero={numero} baja={esBajaConfianza(hallazgo)} /> : null,
              )}
            </Animated.View>
          </GestureDetector>
        </View>

        <Text style={styles.ayuda}>Pellizca para acercar, arrastra para moverte y toca dos veces para volver.</Text>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.texto },
  cabecera: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingTop: 52, paddingBottom: 12 },
  titulo: { ...tipografia.cuerpoFuerte, color: colores.blanco, flexShrink: 1 },
  cerrar: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.blanco,
  },
  cerrarTexto: { ...tipografia.etiqueta, color: colores.blanco },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  ayuda: { ...tipografia.ayuda, color: colores.blanco, textAlign: 'center', paddingHorizontal: 16, paddingBottom: 32, paddingTop: 8 },
  presionado: { opacity: 0.85 },
});
