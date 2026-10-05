import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { formatearDia, formatearHora, type DiaConFranjas } from '../domain/horario';

interface Props {
  // Solo días con alguna franja válida, con sus franjas (instantes UTC).
  dias: DiaConFranjas[];
  diaElegido: string | null;
  franjaElegida: string | null;
  utcOffsetMinutos: number;
  onElegirDia: (clave: string) => void;
  onElegirFranja: (franjaUtc: string) => void;
}

// Días y franjas horarias. Solo ofrece opciones válidas: la persona no puede elegir una hora fuera de las reglas.
export function SelectorFechaHora({ dias, diaElegido, franjaElegida, utcOffsetMinutos, onElegirDia, onElegirFranja }: Props) {
  const dia = dias.find((d) => d.clave === diaElegido) ?? null;

  return (
    <View>
      <Text style={styles.titulo}>Día</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dias}>
        {dias.map((d) => {
          const elegido = d.clave === diaElegido;
          return (
            <Pressable
              key={d.clave}
              onPress={() => onElegirDia(d.clave)}
              accessibilityRole="button"
              accessibilityState={{ selected: elegido }}
              style={[styles.chip, elegido && styles.chipElegido]}
            >
              <Text style={[styles.chipTexto, elegido && styles.chipTextoElegido]} numberOfLines={1}>
                {formatearDia(d)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Text style={styles.titulo}>Hora</Text>
      <View style={styles.franjas}>
        {(dia?.franjas ?? []).map((franja) => {
          const elegida = franja === franjaElegida;
          return (
            <Pressable
              key={franja}
              onPress={() => onElegirFranja(franja)}
              accessibilityRole="button"
              accessibilityState={{ selected: elegida }}
              style={[styles.chip, elegida && styles.chipElegido]}
            >
              <Text style={[styles.chipTexto, elegida && styles.chipTextoElegido]} numberOfLines={1}>
                {formatearHora(franja, utcOffsetMinutos)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  titulo: { ...tipografia.seccion, color: colores.texto, marginTop: 4, marginBottom: 12 },
  dias: { gap: 8, paddingBottom: 4, marginBottom: 12 },
  franjas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  // Los chips toman el ancho de su texto y las franjas saltan de línea: nada se sale de la pantalla.
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.borde,
    backgroundColor: colores.blanco,
  },
  chipElegido: { borderColor: colores.azulMedio, backgroundColor: colores.azulProfundo },
  chipTexto: { ...tipografia.etiqueta, color: colores.texto },
  chipTextoElegido: { color: colores.blanco },
});
