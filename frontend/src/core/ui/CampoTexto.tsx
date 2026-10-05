import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colores, radio } from './tema';

type Icono = ComponentProps<typeof MaterialCommunityIcons>['name'];

interface Props extends TextInputProps {
  etiqueta: string;
  icono: Icono;
  // Muestra el botón de ojo para ver u ocultar el texto.
  esContrasena?: boolean;
  ayuda?: string;
  // Muestra la ayuda en rojo (p. ej. contraseña que no cumple la regla).
  ayudaError?: boolean;
  // Campo de varias líneas: cuántas líneas de alto mínimo tiene (opcional; sin esto es de una línea).
  lineas?: number;
}

export function CampoTexto({ etiqueta, icono, esContrasena, ayuda, ayudaError, lineas, style, ...input }: Props) {
  const multilinea = lineas !== undefined && lineas > 1;
  const [enfocado, setEnfocado] = useState(false);
  const [oculto, setOculto] = useState(true);

  return (
    <View style={styles.contenedor}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <View
        style={[
          styles.caja,
          multilinea && { ...styles.cajaMultilinea, minHeight: lineas * LINEA + 28 },
          enfocado && styles.cajaEnfocada,
          ayudaError && styles.cajaError,
        ]}
      >
        <MaterialCommunityIcons
          name={icono}
          size={20}
          color={enfocado ? colores.azul : colores.textoSuave}
          style={multilinea ? styles.iconoMultilinea : undefined}
        />
        <TextInput
          {...input}
          multiline={multilinea || input.multiline}
          textAlignVertical={multilinea ? 'top' : input.textAlignVertical}
          style={[styles.input, style]}
          placeholderTextColor="#9AA8B8"
          secureTextEntry={esContrasena && oculto}
          onFocus={(e) => {
            setEnfocado(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setEnfocado(false);
            input.onBlur?.(e);
          }}
        />
        {esContrasena && (
          <Pressable
            onPress={() => setOculto((v) => !v)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={oculto ? 'Mostrar contraseña' : 'Ocultar contraseña'}
          >
            <MaterialCommunityIcons name={oculto ? 'eye-outline' : 'eye-off-outline'} size={20} color={colores.textoSuave} />
          </Pressable>
        )}
      </View>
      {ayuda ? <Text style={[styles.ayuda, ayudaError && styles.ayudaError]}>{ayuda}</Text> : null}
    </View>
  );
}

// Alto aproximado de una línea de texto, para calcular el alto mínimo de un campo de varias líneas.
const LINEA = 22;

const styles = StyleSheet.create({
  contenedor: { marginBottom: 16 },
  etiqueta: { marginBottom: 6, fontSize: 14, fontWeight: '600', color: colores.texto },
  caja: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    height: 52,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.borde,
    backgroundColor: colores.fondo,
  },
  // Varias líneas: la caja crece (sin alto fijo) y el ícono queda arriba.
  cajaMultilinea: { height: undefined, alignItems: 'flex-start', paddingVertical: 14 },
  iconoMultilinea: { marginTop: 2 },
  cajaEnfocada: { borderColor: colores.azulMedio, backgroundColor: colores.blanco },
  input: { flex: 1, fontSize: 16, color: colores.texto },
  cajaError: { borderColor: colores.error },
  ayuda: { marginTop: 6, fontSize: 12, color: colores.textoSuave },
  ayudaError: { color: colores.error },
});
