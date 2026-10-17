import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { avisosVisibles, textoAviso } from '../domain/textos';
import type { AvisoDelConductor } from '../domain/tipos';

// HU15 · T36 · RH15-78 — Banner del panel del conductor con las respuestas del cliente que todavía no vio. Cada aviso es un botón (≥ 44 dp) que abre el reporte
// de ese servicio; el aviso desaparece cuando se abre el reporte (la pantalla lo marca como visto). Sin avisos no se pinta nada. Máximo 3 a la vez.
interface Props {
  avisos: readonly AvisoDelConductor[];
  onAbrir: (servicioId: string) => void;
}

export function BannerAvisosReporte({ avisos, onAbrir }: Props) {
  const { visibles, restantes } = avisosVisibles(avisos);
  if (visibles.length === 0) return null;

  return (
    <View style={styles.contenedor}>
      {visibles.map((aviso) => {
        const texto = textoAviso(aviso);
        if (texto === null) return null;
        return (
          <Pressable
            key={aviso.reporteId}
            onPress={() => onAbrir(aviso.servicioId)}
            accessibilityRole="button"
            accessibilityLabel={`${texto} Toca para ver el reporte.`}
            style={({ pressed }) => [styles.aviso, pressed && styles.presionado]}
          >
            <MaterialCommunityIcons name="message-alert-outline" size={24} color={colores.info} />
            <Text style={styles.texto}>{texto}</Text>
            <MaterialCommunityIcons name="chevron-right" size={24} color={colores.info} />
          </Pressable>
        );
      })}
      {restantes > 0 ? <Text style={styles.resto}>{restantes === 1 ? 'Y 1 aviso más.' : `Y ${restantes} avisos más.`}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { gap: 8 },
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
  resto: { ...tipografia.ayuda, color: colores.textoSuave },
  presionado: { opacity: 0.85 },
});
