import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { colores, tipografia } from '@/core/ui/tema';
import { posicionInsignia, rectanguloVisible } from '../domain/geometria';
import type { ZonaAproximada as Zona } from '../domain/tipos';

// HU15 · T34 · RH15-14, RH15-68 — La zona de un hallazgo dibujada sobre la foto, SIEMPRE como zona APROXIMADA: esquinas redondeadas, un relleno suave y un trazo PUNTEADO (nunca un
// recuadro que parezca exacto; un modelo de lenguaje no localiza con precisión). Encima solo va un círculo con el NÚMERO del hallazgo (el mismo de su fila en la lista, que dice el tipo,
// la parte y la foto): nada de textos largos tapando la imagen. Una zona diminuta se dibuja con un tamaño mínimo para que se vea.
//  · la confianza baja se distingue SIN depender solo del color: otro punteado y un «?» junto al número (el pie de la foto lo explica);
//  · lleva un contorno claro debajo del punteado oscuro para leerse sobre cualquier fondo;
//  · es solo una marca: no recibe toques y no se anuncia al lector de pantalla (la lista de hallazgos ya dice lo mismo).
interface Props {
  zona: Zona;
  // Número del hallazgo (1, 2, 3…), el mismo de la lista.
  numero: number;
  baja?: boolean;
}

const GROSOR = 2;
const GROSOR_CONTORNO = 4.5;
const PUNTEADO = '7 4';
const PUNTEADO_BAJA = '2 6';
const TAMANO_INSIGNIA = 26;
const MINIMO = 28;

export function ZonaAproximada({ zona, numero, baja = false }: Props) {
  const [tamano, setTamano] = useState({ ancho: 0, alto: 0 });
  const rectangulo = rectanguloVisible(zona, tamano.ancho, tamano.alto, MINIMO);
  const insignia = posicionInsignia(zona, tamano.ancho, tamano.alto, TAMANO_INSIGNIA);
  const punteado = baja ? PUNTEADO_BAJA : PUNTEADO;

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setTamano({ ancho: e.nativeEvent.layout.width, alto: e.nativeEvent.layout.height })}
    >
      {rectangulo && insignia && (
        <>
          <Svg width={tamano.ancho} height={tamano.alto} style={StyleSheet.absoluteFill}>
            <Rect x={rectangulo.x} y={rectangulo.y} width={rectangulo.ancho} height={rectangulo.alto} rx={8} fill={colores.celeste} fillOpacity={0.22} stroke={colores.blanco} strokeWidth={GROSOR_CONTORNO} strokeDasharray={punteado} />
            <Rect x={rectangulo.x} y={rectangulo.y} width={rectangulo.ancho} height={rectangulo.alto} rx={8} fill="none" stroke={colores.azulProfundo} strokeWidth={GROSOR} strokeDasharray={punteado} />
          </Svg>
          <View style={[styles.insignia, { left: insignia.izquierda, top: insignia.arriba }]}>
            <Text style={styles.insigniaTexto} numberOfLines={1}>
              {baja ? `${numero}?` : String(numero)}
            </Text>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  insignia: {
    position: 'absolute',
    height: TAMANO_INSIGNIA,
    minWidth: TAMANO_INSIGNIA,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderRadius: TAMANO_INSIGNIA / 2,
    borderWidth: 2,
    borderColor: colores.blanco,
    backgroundColor: colores.azulProfundo,
  },
  insigniaTexto: { ...tipografia.etiqueta, color: colores.blanco },
});
