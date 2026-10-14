import { StyleSheet, View, type ViewStyle } from 'react-native';
import { colores } from '@/core/ui/tema';
import type { SiluetaId } from '../domain/tipos';

// HU13 · T44 — Guía de encuadre de cada ángulo, dibujada con vistas de React Native (sin react-native-svg): contornos simples y
// genéricos, originales. Es solo una GUÍA para el conductor: no recibe eventos táctiles. La app no verifica que la foto muestre
// ese ángulo (eso no lo hace ningún modelo en esta HU); el encuadre lo guía la silueta y lo confirma la persona.
interface Props {
  silueta: SiluetaId;
  // Ancho en dp; la altura se deriva de la silueta. Por defecto el de la vista previa de la cámara.
  ancho?: number;
  color?: string;
}

const GROSOR = 3;
const rect = (w: number, h: number, extra: ViewStyle = {}): ViewStyle => ({ width: w, height: h, ...extra });

export function SiluetaAngulo({ silueta, ancho = 260, color = colores.blanco }: Props) {
  const borde = { borderColor: color, borderWidth: GROSOR };
  const u = ancho / 100; // unidad: 1 % del ancho

  const contenido = (() => {
    switch (silueta) {
      case 'frente':
      case 'trasera':
        return (
          <>
            <View style={[borde, rect(70 * u, 20 * u, { borderRadius: 8 * u, marginTop: 0 })]} />
            <View style={[borde, rect(96 * u, 30 * u, { borderRadius: 10 * u, marginTop: -3 })]}>
              <View style={styles.faros}>
                <View style={[borde, rect(14 * u, 14 * u, { borderRadius: 7 * u })]} />
                <View style={[borde, rect(14 * u, 14 * u, { borderRadius: 7 * u })]} />
              </View>
            </View>
            <View style={styles.ruedasFrente}>
              <View style={[borde, rect(14 * u, 16 * u, { borderRadius: 3 * u })]} />
              <View style={[borde, rect(14 * u, 16 * u, { borderRadius: 3 * u })]} />
            </View>
          </>
        );
      case 'lateral':
        return (
          <>
            <View style={[borde, rect(54 * u, 20 * u, { borderTopLeftRadius: 14 * u, borderTopRightRadius: 18 * u, alignSelf: 'center' })]} />
            <View style={[borde, rect(96 * u, 26 * u, { borderRadius: 10 * u, marginTop: -3 })]} />
            <View style={styles.ruedasLado}>
              <View style={[borde, rect(22 * u, 22 * u, { borderRadius: 11 * u })]} />
              <View style={[borde, rect(22 * u, 22 * u, { borderRadius: 11 * u })]} />
            </View>
          </>
        );
      case 'capo':
        return (
          <View style={[borde, rect(90 * u, 64 * u, { borderRadius: 14 * u, alignItems: 'center', justifyContent: 'center' })]}>
            <View style={[borde, rect(58 * u, 36 * u, { borderRadius: 10 * u })]} />
          </View>
        );
      case 'rueda':
        return (
          <View style={[borde, rect(64 * u, 64 * u, { borderRadius: 32 * u, alignItems: 'center', justifyContent: 'center' })]}>
            <View style={[borde, rect(38 * u, 38 * u, { borderRadius: 19 * u, alignItems: 'center', justifyContent: 'center' })]}>
              <View style={[borde, rect(12 * u, 12 * u, { borderRadius: 6 * u })]} />
            </View>
          </View>
        );
      case 'tablero':
        return (
          <>
            <View style={[borde, rect(96 * u, 22 * u, { borderRadius: 10 * u, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' })]}>
              <View style={[borde, rect(14 * u, 10 * u, { borderRadius: 3 * u })]} />
              <View style={[borde, rect(14 * u, 10 * u, { borderRadius: 3 * u })]} />
            </View>
            <View style={styles.volante}>
              <View style={[borde, rect(34 * u, 34 * u, { borderRadius: 17 * u })]} />
            </View>
          </>
        );
      case 'interior':
        return (
          <View style={styles.asientos}>
            <View style={[borde, rect(30 * u, 40 * u, { borderRadius: 8 * u })]} />
            <View style={[borde, rect(30 * u, 40 * u, { borderRadius: 8 * u })]} />
          </View>
        );
      case 'baul':
        return (
          <>
            <View style={[borde, rect(84 * u, 12 * u, { borderRadius: 6 * u, transform: [{ rotate: '-4deg' }] })]} />
            <View style={[borde, rect(84 * u, 44 * u, { borderRadius: 8 * u, marginTop: 4 * u })]} />
          </>
        );
    }
  })();

  return (
    <View pointerEvents="none" style={styles.contenedor} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {contenido}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { alignItems: 'center', justifyContent: 'center' },
  faros: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8 },
  ruedasFrente: { flexDirection: 'row', justifyContent: 'space-between', width: '84%', marginTop: -2 },
  ruedasLado: { flexDirection: 'row', justifyContent: 'space-between', width: '70%', marginTop: -10 },
  volante: { marginTop: 10, alignItems: 'center' },
  asientos: { flexDirection: 'row', gap: 16 },
});
