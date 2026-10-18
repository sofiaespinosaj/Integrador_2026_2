import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState, type ComponentProps } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';

type Icono = ComponentProps<typeof MaterialCommunityIcons>['name'];

// HU15 — Un menú desplegable simple (sin librerías) con el mismo aspecto que los campos de la app: un botón que muestra lo elegido y, al tocarlo, abre la lista de opciones en
// una hoja sobre la pantalla (Modal). Así el contenido de abajo NO se empuja ni se mueve al abrirlo. Al elegir, se cierra.
// Con `permitirQuitar` la primera opción deja la elección en blanco (para campos opcionales).
export interface OpcionSelector {
  valor: string;
  etiqueta: string;
}

interface Props {
  etiqueta: string;
  icono: Icono;
  opciones: readonly OpcionSelector[];
  valor: string | null;
  onElegir: (valor: string | null) => void;
  // Lo que se ve mientras no hay nada elegido.
  textoSinElegir: string;
  // Agrega una primera opción con este texto que deja el campo en blanco.
  permitirQuitar?: string;
}

export function SelectorDesplegable({ etiqueta, icono, opciones, valor, onElegir, textoSinElegir, permitirQuitar }: Props) {
  const [abierto, setAbierto] = useState(false);
  const elegidaActual = opciones.find((o) => o.valor === valor);
  const textoVisible = elegidaActual ? elegidaActual.etiqueta : textoSinElegir;
  const lista: readonly { valor: string | null; etiqueta: string }[] = permitirQuitar ? [{ valor: null, etiqueta: permitirQuitar }, ...opciones] : opciones;

  return (
    <View style={styles.contenedor}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <Pressable
        onPress={() => setAbierto(true)}
        accessibilityRole="combobox"
        accessibilityLabel={`${etiqueta}: ${textoVisible}`}
        accessibilityState={{ expanded: abierto }}
        style={({ pressed }) => [styles.cabecera, pressed && styles.presionado]}
      >
        <MaterialCommunityIcons name={icono} size={20} color={colores.textoSuave} />
        <Text style={[styles.cabeceraTexto, !elegidaActual && styles.cabeceraVacia]} numberOfLines={1}>
          {textoVisible}
        </Text>
        <MaterialCommunityIcons name="chevron-down" size={24} color={colores.azul} />
      </Pressable>

      <Modal visible={abierto} transparent animationType="fade" onRequestClose={() => setAbierto(false)}>
        <View style={styles.pantalla}>
          <Pressable style={styles.fondo} onPress={() => setAbierto(false)} accessibilityRole="button" accessibilityLabel="Cerrar la lista" />
          <View style={styles.hoja}>
            <Text style={styles.hojaTitulo} accessibilityRole="header">
              {etiqueta}
            </Text>
            <ScrollView nestedScrollEnabled style={styles.scroll}>
              {lista.map((o) => {
                const elegida = o.valor === valor;
                return (
                  <Pressable
                    key={o.valor ?? 'sin-valor'}
                    onPress={() => {
                      onElegir(o.valor);
                      setAbierto(false);
                    }}
                    accessibilityRole="radio"
                    accessibilityLabel={o.etiqueta}
                    accessibilityState={{ selected: elegida }}
                    style={({ pressed }) => [styles.opcion, elegida && styles.opcionElegida, pressed && styles.presionado]}
                  >
                    <Text style={[styles.opcionTexto, elegida && styles.opcionTextoElegida]}>{o.etiqueta}</Text>
                    {elegida ? <MaterialCommunityIcons name="check" size={20} color={colores.azul} /> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { gap: 6 },
  etiqueta: { ...tipografia.etiqueta, color: colores.texto },
  cabecera: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.borde,
    backgroundColor: colores.fondo,
  },
  cabeceraTexto: { ...tipografia.cuerpo, color: colores.texto, flex: 1 },
  cabeceraVacia: { color: colores.textoSuave },
  pantalla: { flex: 1, justifyContent: 'flex-end' },
  fondo: { ...StyleSheet.absoluteFill, backgroundColor: colores.texto, opacity: 0.45 },
  hoja: {
    backgroundColor: colores.blanco,
    borderTopLeftRadius: radio.tarjeta,
    borderTopRightRadius: radio.tarjeta,
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 28,
    gap: 8,
  },
  hojaTitulo: { ...tipografia.seccion, color: colores.texto },
  scroll: { maxHeight: 360 },
  opcion: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: radio.campo },
  opcionElegida: { backgroundColor: colores.espuma },
  opcionTexto: { ...tipografia.cuerpo, color: colores.texto, flexShrink: 1 },
  opcionTextoElegida: { color: colores.azul },
  presionado: { opacity: 0.85 },
});
