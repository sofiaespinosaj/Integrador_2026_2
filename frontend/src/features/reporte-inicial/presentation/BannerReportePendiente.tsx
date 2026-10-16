import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { PendienteDelCliente } from '../domain/tipos';

// HU15 · T40 · RH15-36, RH15-72 — Banner del CLIENTE: su conductor le envió el reporte del estado del vehículo y falta su respuesta. Es un botón (≥ 44 dp) que abre la pantalla
// del reporte. Sin pendiente no se pinta nada. Si pasaron más de 24 h (lo calcula el servidor) el texto lo dice. Desaparece solo al responder: la pantalla que lo
// muestra vuelve a leer los pendientes al recuperar el foco.
interface Props {
  pendiente: PendienteDelCliente | null | undefined;
  onAbrir: () => void;
}

export function BannerReportePendiente({ pendiente, onAbrir }: Props) {
  if (!pendiente) return null;
  const texto = pendiente.sinRespuesta ? 'Tienes un reporte esperando tu respuesta hace más de 24 horas.' : 'Tienes un reporte del estado de tu vehículo por revisar.';

  return (
    <Pressable
      onPress={onAbrir}
      accessibilityRole="button"
      accessibilityLabel={`${texto} Toca para revisarlo.`}
      style={({ pressed }) => [styles.aviso, pressed && styles.presionado]}
    >
      <MaterialCommunityIcons name="file-document-alert-outline" size={24} color={colores.info} />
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
