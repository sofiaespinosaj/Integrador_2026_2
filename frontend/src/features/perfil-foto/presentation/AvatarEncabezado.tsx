import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colores } from '@/core/ui/tema';
import { useMiFotoEncabezado } from '../application/useMiFotoEncabezado';

interface Props {
  lado: number;
  // Lo que se muestra cuando no hay foto (iniciales o ícono de persona): el aspecto de siempre.
  children: ReactNode;
}

// HU44 — Avatar del encabezado de Inicio (cliente y conductor), al lado de la campana: la foto de perfil si la hay; si no, `children`. No es
// táctil por sí solo: el botón que lo contiene lleva a «Mi perfil». `cachePolicy="none"`: la URL es privada y vence, y la foto no debe quedar
// en el disco del teléfono (R-08).
export function AvatarEncabezado({ lado, children }: Props) {
  const { url, alFallarImagen } = useMiFotoEncabezado();
  const [rota, setRota] = useState<string | null>(null);
  const mostrar = url !== null && url !== rota;

  return (
    <View style={[styles.caja, { width: lado, height: lado, borderRadius: lado / 2 }]}>
      {mostrar ? (
        <Image
          source={{ uri: url }}
          style={{ width: lado, height: lado }}
          contentFit="cover"
          cachePolicy="none"
          accessibilityIgnoresInvertColors
          onError={() => {
            setRota(url);
            alFallarImagen();
          }}
        />
      ) : (
        children
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { overflow: 'hidden', backgroundColor: colores.espuma, alignItems: 'center', justifyContent: 'center' },
});
