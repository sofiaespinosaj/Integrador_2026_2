import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';

// HU15 — Un menú desplegable simple (sin librerías): un botón que muestra lo elegido y, al tocarlo, abre la lista de opciones justo debajo. Al elegir, se cierra.
// Con `permitirQuitar` la primera opción deja la elección en blanco (para campos opcionales).
export interface OpcionSelector {
  valor: string;
  etiqueta: string;
}

interface Props {
  etiqueta: string;
  opciones: readonly OpcionSelector[];
  valor: string | null;
  onElegir: (valor: string | null) => void;
  // Lo que se ve mientras no hay nada elegido.
  textoSinElegir: string;
  // Agrega una primera opción con este texto que deja el campo en blanco.
  permitirQuitar?: string;
}

export function SelectorDesplegable({ etiqueta, opciones, valor, onElegir, textoSinElegir, permitirQuitar }: Props) {
  const [abierto, setAbierto] = useState(false);
  const elegida = opciones.find((o) => o.valor === valor);
  const textoVisible = elegida ? elegida.etiqueta : textoSinElegir;
  const lista: readonly { valor: string | null; etiqueta: string }[] = permitirQuitar ? [{ valor: null, etiqueta: permitirQuitar }, ...opciones] : opciones;

  return (
    <View style={styles.contenedor}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <Pressable
        onPress={() => setAbierto((a) => !a)}
        accessibilityRole="combobox"
        accessibilityLabel={`${etiqueta}: ${textoVisible}`}
        accessibilityState={{ expanded: abierto }}
        style={({ pressed }) => [styles.cabecera, pressed && styles.presionado]}
      >
        <Text style={[styles.cabeceraTexto, !elegida && styles.cabeceraVacia]} numberOfLines={1}>
          {textoVisible}
        </Text>
        <MaterialCommunityIcons name={abierto ? 'chevron-up' : 'chevron-down'} size={24} color={colores.azul} />
      </Pressable>

      {abierto ? (
        <View style={styles.lista}>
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
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { gap: 6 },
  etiqueta: { ...tipografia.etiqueta, color: colores.texto },
  cabecera: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.azul,
    backgroundColor: colores.blanco,
  },
  cabeceraTexto: { ...tipografia.cuerpo, color: colores.texto, flexShrink: 1 },
  cabeceraVacia: { color: colores.textoSuave },
  lista: { borderRadius: radio.campo, borderWidth: 1, borderColor: colores.borde, backgroundColor: colores.blanco, overflow: 'hidden' },
  scroll: { maxHeight: 260 },
  opcion: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  opcionElegida: { backgroundColor: colores.azul },
  opcionTexto: { ...tipografia.cuerpo, color: colores.texto },
  opcionTextoElegida: { color: colores.blanco },
  presionado: { opacity: 0.85 },
});
