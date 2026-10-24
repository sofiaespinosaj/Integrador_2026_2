import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { EstadoParaPantalla } from '../domain/tipos';

// HU19 · T57 · RH19-44 — Banner del CLIENTE: su conductor confirmó el reporte comparativo y falta su respuesta (validarlo o decir que no está de acuerdo). Es un botón (≥ 44 dp) que
// abre la pantalla del reporte. Sin reporte por revisar no se pinta nada. Desaparece solo al responder: la pantalla que lo muestra vuelve a leer el estado al recuperar el foco.
interface Props {
  estado: Pick<EstadoParaPantalla, 'estado'> | null | undefined;
  onAbrir: () => void;
}

export function BannerReporteFinal({ estado, onAbrir }: Props) {
  if (estado?.estado !== 'confirmado_conductor') return null;
  const texto = 'Tienes el reporte comparativo de tu vehículo por revisar.';

  return (
    <Pressable onPress={onAbrir} accessibilityRole="button" accessibilityLabel={`${texto} Toca para revisarlo.`} style={({ pressed }) => [styles.aviso, pressed && styles.presionado]}>
      <MaterialCommunityIcons name="file-compare" size={24} color={colores.info} />
      <Text style={styles.texto}>{texto}</Text>
      <MaterialCommunityIcons name="chevron-right" size={24} color={colores.info} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  aviso: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.info,
    backgroundColor: colores.infoFondo,
  },
  texto: { ...tipografia.cuerpoFuerte, flex: 1, color: colores.info },
  presionado: { opacity: 0.85 },
});
