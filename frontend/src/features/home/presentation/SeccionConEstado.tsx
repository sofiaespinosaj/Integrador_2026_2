import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, radio } from '@/core/ui/tema';
import type { EstadoSeccion } from '../domain/seccion';

interface Props<T> {
  estado: EstadoSeccion<T>;
  onReintentar: () => void;
  // Alto del esqueleto: parecido al del contenido para que no haya saltos de diseño al cargar.
  alturaEsqueleto: number;
  // Contenido con datos (incluido el caso de una lista vacía, que cada sección pinta a su manera).
  children: (datos: T) => ReactNode;
}

// Resuelve la carga y el error de UNA sección de Inicio. Un fallo aquí no afecta a las demás secciones.
//  - cargando: esqueleto de altura fija.
//  - error sin datos: mensaje en español y «Reintentar» (solo de esta sección).
//  - con datos: el contenido; si una recarga falló, un aviso encima que no lo tapa.
export function SeccionConEstado<T>({ estado, onReintentar, alturaEsqueleto, children }: Props<T>) {
  if (estado.fase === 'cargando' || (estado.fase === 'listo' && estado.datos === null)) {
    return <View style={[styles.esqueleto, { height: alturaEsqueleto }]} accessibilityLabel="Cargando" />;
  }

  if (estado.fase === 'error' || estado.datos === null) {
    return (
      <View>
        <Aviso texto={estado.error ?? 'No pudimos cargar esta sección. Intenta de nuevo'} />
        <Boton texto="Reintentar" variante="secundario" onPress={onReintentar} />
      </View>
    );
  }

  return (
    <View>
      {estado.error ? <Aviso texto={estado.error} /> : null}
      {children(estado.datos)}
    </View>
  );
}

const styles = StyleSheet.create({
  esqueleto: { borderRadius: radio.tarjeta, backgroundColor: colores.espuma, borderWidth: 1, borderColor: colores.borde },
});
