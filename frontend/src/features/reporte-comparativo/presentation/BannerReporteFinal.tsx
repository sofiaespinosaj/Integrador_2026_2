import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { textoBannerCliente } from '../domain/respuestaCliente';
import type { EstadoParaPantalla } from '../domain/tipos';

// HU19 · T57 · RH19-41, RH19-44 — Banner del CLIENTE en el detalle del servicio: su conductor confirmó el reporte comparativo. Antes de responder invita a revisarlo; DESPUÉS (validado,
// en desacuerdo o resuelto) dice en qué quedó y sigue permitiendo abrirlo, para que el cliente siempre pueda consultar el reporte. Es un botón (≥ 44 dp) que abre la pantalla del
// reporte. Sin reporte confirmado no se pinta nada. La pantalla que lo muestra vuelve a leer el estado al recuperar el foco.
interface Props {
  estado: Pick<EstadoParaPantalla, 'estado'> | null | undefined;
  onAbrir: () => void;
}

export function BannerReporteFinal({ estado, onAbrir }: Props) {
  const texto = textoBannerCliente(estado?.estado);
  if (texto === null) return null;

  return (
    <Pressable onPress={onAbrir} accessibilityRole="button" accessibilityLabel={`${texto} Toca para verlo.`} style={({ pressed }) => [styles.aviso, pressed && styles.presionado]}>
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
