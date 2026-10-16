import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { colores, tipografia } from '@/core/ui/tema';
import { posicionRotulo, rectanguloEnPixeles } from '../domain/geometria';
import type { ZonaAproximada as Zona } from '../domain/tipos';

// HU15 · T34 · RH15-14, RH15-68 — La zona de un hallazgo dibujada sobre la foto, SIEMPRE como «zona aproximada»: trazo punteado y rótulo, nunca un recuadro
// que parezca exacto (un modelo de lenguaje no localiza con precisión). Se pone encima de la foto, en un contenedor del mismo tamaño.
//  · el rótulo lleva el número del hallazgo (el mismo de su fila en la lista, que es la ALTERNATIVA en texto para quien no ve el dibujo);
//  · la confianza baja se distingue SIN depender solo del color: otro punteado (más espaciado) y el rótulo dice «Confianza baja»;
//  · lleva un contorno oscuro debajo para leerse sobre cualquier fondo;
//  · es solo una marca: no recibe toques y no se anuncia al lector de pantalla (la lista de hallazgos ya dice lo mismo).
interface Props {
  zona: Zona;
  // Número del hallazgo (1, 2, 3…), el mismo de la lista.
  numero: number;
  baja?: boolean;
}

const GROSOR = 2.4;
const GROSOR_CONTORNO = 5.4;
const PUNTEADO = '8 5';
const PUNTEADO_BAJA = '2 7';
const ALTO_ROTULO = 22;

export function ZonaAproximada({ zona, numero, baja = false }: Props) {
  const [tamano, setTamano] = useState({ ancho: 0, alto: 0 });
  const rectangulo = rectanguloEnPixeles(zona, tamano.ancho, tamano.alto);
  const rotulo = posicionRotulo(zona, tamano.ancho, tamano.alto, ALTO_ROTULO);
  const punteado = baja ? PUNTEADO_BAJA : PUNTEADO;

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setTamano({ ancho: e.nativeEvent.layout.width, alto: e.nativeEvent.layout.height })}
    >
      {rectangulo && rotulo && (
        <>
          <Svg width={tamano.ancho} height={tamano.alto} style={StyleSheet.absoluteFill}>
            <Rect x={rectangulo.x} y={rectangulo.y} width={rectangulo.ancho} height={rectangulo.alto} fill="none" stroke={colores.azulProfundo} strokeWidth={GROSOR_CONTORNO} strokeDasharray={punteado} />
            <Rect x={rectangulo.x} y={rectangulo.y} width={rectangulo.ancho} height={rectangulo.alto} fill="none" stroke={colores.blanco} strokeWidth={GROSOR} strokeDasharray={punteado} />
          </Svg>
          <View style={[styles.rotulo, { left: rotulo.izquierda, top: rotulo.arriba }]}>
            <Text style={styles.rotuloTexto} numberOfLines={1}>
              {baja ? `${numero} · Zona aproximada · Confianza baja` : `${numero} · Zona aproximada`}
            </Text>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  rotulo: {
    position: 'absolute',
    height: ALTO_ROTULO,
    maxWidth: '100%',
    justifyContent: 'center',
    paddingHorizontal: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colores.azulProfundo,
    backgroundColor: colores.blanco,
  },
  rotuloTexto: { ...tipografia.ayuda, color: colores.texto },
});
