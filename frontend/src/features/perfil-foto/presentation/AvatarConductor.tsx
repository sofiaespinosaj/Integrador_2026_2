import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colores, tipografia } from '@/core/ui/tema';

interface Props {
  fotoUrl: string | null;
  // Iniciales para cuando no hay foto; sin ellas se muestra el ícono de persona.
  iniciales?: string | null;
  lado: number;
  onErrorImagen?: () => void;
}

// HU44 · T-19 · RF-05 — Foto circular del conductor asignado; sin foto, sus iniciales o el ícono de persona. No es táctil por sí sola: quien
// la usa decide qué pasa al tocarla. `cachePolicy="none"`: las URLs son privadas y vencen, y la foto no debe quedar en el disco (R-08).
export function AvatarConductor({ fotoUrl, iniciales, lado, onErrorImagen }: Props) {
  const [rota, setRota] = useState<string | null>(null);
  // Una URL nueva (tras renovarla) es distinta de la que falló y se intenta de nuevo sin más.
  const mostrar = fotoUrl !== null && fotoUrl !== rota;

  return (
    <View style={[styles.caja, { width: lado, height: lado, borderRadius: lado / 2 }]}>
      {mostrar ? (
        <Image
          source={{ uri: fotoUrl }}
          style={{ width: lado, height: lado }}
          contentFit="cover"
          cachePolicy="none"
          accessibilityIgnoresInvertColors
          onError={() => {
            setRota(fotoUrl);
            onErrorImagen?.();
          }}
        />
      ) : iniciales ? (
        <Text style={[styles.iniciales, { fontSize: Math.max(14, Math.round(lado / 3)) }]}>{iniciales}</Text>
      ) : (
        <MaterialCommunityIcons name="account" size={Math.round(lado * 0.55)} color={colores.azul} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  caja: { overflow: 'hidden', backgroundColor: colores.espuma, alignItems: 'center', justifyContent: 'center' },
  iniciales: { ...tipografia.seccion, color: colores.azulProfundo },
});
