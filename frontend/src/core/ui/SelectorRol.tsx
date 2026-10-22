import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RolRegistrable } from '@/features/auth/domain/tipos';
import { colores, radio } from './tema';

// Opciones disponibles para el usuario: cliente, conductor o lavadero aliado (HU20).
const OPCIONES = [
  { rol: 'cliente', titulo: 'Cliente', detalle: 'Quiero lavar mi carro', icono: 'car-side' },
  { rol: 'conductor', titulo: 'Conductor', detalle: 'Prestar el servicio', icono: 'steering' },
  { rol: 'lavadero', titulo: 'Lavadero', detalle: 'Establecimiento', icono: 'storefront-outline' },
] as const;

interface Props {
  valor: RolRegistrable | null;
  onCambiar: (rol: RolRegistrable) => void;
}

export function SelectorRol({ valor, onCambiar }: Props) {
  return (
    <View style={styles.contenedor}>
      <Text style={styles.etiqueta}>¿Cómo vas a usar LavaCarTi?</Text>
      <View style={styles.fila}>
        {OPCIONES.map((o) => {
          const activa = valor === o.rol;
          return (
            <Pressable
              key={o.rol}
              onPress={() => onCambiar(o.rol)}
              style={[styles.opcion, activa && styles.opcionActiva]}
              accessibilityRole="radio"
              accessibilityState={{ selected: activa }}
            >
              <View style={[styles.icono, activa && styles.iconoActivo]}>
                <MaterialCommunityIcons name={o.icono as any} size={24} color={activa ? colores.blanco : colores.azul} />
              </View>
              <Text style={[styles.titulo, activa && styles.tituloActivo]} numberOfLines={1}>{o.titulo}</Text>
              <Text style={styles.detalle} numberOfLines={2}>{o.detalle}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { marginBottom: 18 },
  etiqueta: { marginBottom: 8, fontSize: 14, fontWeight: '600', color: colores.texto },
  fila: { flexDirection: 'row', gap: 8 },
  opcion: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.borde,
    backgroundColor: colores.fondo,
  },
  opcionActiva: { borderColor: colores.azul, backgroundColor: colores.espuma },
  icono: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  iconoActivo: { backgroundColor: colores.azul },
  titulo: { fontSize: 13, fontWeight: '700', color: colores.texto, textAlign: 'center' },
  tituloActivo: { color: colores.azul },
  detalle: { marginTop: 2, fontSize: 11, color: colores.textoSuave, textAlign: 'center' },
});
