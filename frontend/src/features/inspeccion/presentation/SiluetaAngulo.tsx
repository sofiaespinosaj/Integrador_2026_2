import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Path, Rect, Use } from 'react-native-svg';
import { colores } from '@/core/ui/tema';
import type { SiluetaId } from '../domain/tipos';
import { dibujoDe, type Trazo } from './siluetas-trazos';

// HU13 · T44 — Guía de encuadre de cada ángulo: contornos finos de un vehículo (lateral, frente, trasera, capó, rueda, tablero, asientos
// y baúl), genéricos y originales, dibujados con react-native-svg a partir de los trazos de `siluetas-trazos.ts`. Es solo una GUÍA
// para el conductor: no recibe eventos táctiles. La app no verifica que la foto muestre ese ángulo (eso no lo hace ningún modelo en esta
// HU); el encuadre lo guía la silueta y lo confirma la persona. Lleva un contorno oscuro debajo para leerse sobre cualquier fondo.
interface Props {
  silueta: SiluetaId;
  // Ancho en dp; la altura se deriva de la proporción de la silueta. Por defecto el de la vista previa de la cámara.
  ancho?: number;
  color?: string;
}

const GROSOR = 2.4;
const GROSOR_SOMBRA = 5.4;
const PUNTEADO = '4 3';

function Elemento({ trazo }: { trazo: Trazo }) {
  const punteado = 'punteado' in trazo && trazo.punteado ? PUNTEADO : undefined;
  switch (trazo.t) {
    case 'path':
      return <Path d={trazo.d} strokeDasharray={punteado} />;
    case 'circle':
      return <Circle cx={trazo.cx} cy={trazo.cy} r={trazo.r} strokeDasharray={punteado} />;
    case 'ellipse':
      return <Ellipse cx={trazo.cx} cy={trazo.cy} rx={trazo.rx} ry={trazo.ry} />;
    case 'rect':
      return <Rect x={trazo.x} y={trazo.y} width={trazo.w} height={trazo.h} rx={trazo.rx} strokeDasharray={punteado} />;
  }
}

export function SiluetaAngulo({ silueta, ancho = 260, color = colores.blanco }: Props) {
  const dibujo = dibujoDe(silueta);
  const alto = (ancho * dibujo.alto) / dibujo.ancho;

  return (
    <View pointerEvents="none" style={styles.contenedor} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={ancho} height={alto} viewBox={`0 0 ${dibujo.ancho} ${dibujo.alto}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
        <Defs>
          <G id="trazos-silueta">
            {dibujo.trazos.map((trazo, i) => (
              <Elemento key={i} trazo={trazo} />
            ))}
          </G>
        </Defs>
        <Use href="#trazos-silueta" stroke={colores.texto} strokeOpacity={0.45} strokeWidth={GROSOR_SOMBRA} />
        <Use href="#trazos-silueta" stroke={color} strokeWidth={GROSOR} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { alignItems: 'center', justifyContent: 'center' },
});
